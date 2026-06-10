// common.wgsl — shared constants, structs, ray generation, intersections.
//
// ⚠ CONSTANTS MIRRORED VERBATIM from src/core/constants.ts (REQUIREMENTS
// §5.3). Any change there must be applied here in the same commit.
//
// ⚠ PAIRING RULE (REQUIREMENTS §5.4): the intersection functions below are a
// line-by-line port of src/core/intersect.ts. Any edit to either side
// requires the matching edit on the other side + a parity-spec re-run
// (tests/e2e/parity.spec.ts).

const EPS_T: f32 = 1e-4;
const EPS_OFFSET: f32 = 1e-3;
const MAX_RAY_DIST: f32 = 1000.0;

// Primitive kind ids — mirrored from src/gpu/layout.ts.
const KIND_PLANE: u32 = 0u;
const KIND_SPHERE: u32 = 1u;
const KIND_BOX: u32 = 2u;
const KIND_QUAD: u32 = 3u;
const KIND_DISC: u32 = 4u;
const KIND_CAPSULE: u32 = 5u;

// First slot of the reserved beam-segment tail — mirrored from layout.ts.
const BEAM_SLOT_START: u32 = 64u;

// Debug render modes (REQUIREMENTS §5.6).
const MODE_BEAUTY: u32 = 0u;
const MODE_NORMALS: u32 = 1u;
const MODE_PRIM_ID: u32 = 2u;
const MODE_HIT_T: u32 = 3u;
const MODE_ALBEDO: u32 = 4u;
const MODE_DIRECT: u32 = 5u;

// Frame/camera uniform — byte layout owned by src/gpu/layout.ts (vec4-only:
// vec3 and bare scalars are BANNED in GPU-visible structs, REQUIREMENTS §5.1).
//   origin.xyz   camera position    origin.w   tan(fovY/2)
//   right.xyz    camera right       right.w    aspect (w/h)
//   up.xyz       camera up          up.w       time (seconds)
//   forward.xyz  camera forward     forward.w  pad
//   resolution   (w, h, 1/w, 1/h) of the trace target
//   info         (primCount, renderMode, rngFrame, pad) as u32 — rngFrame
//                is FROZEN while moving so the 1-spp image is stably
//                aliased, never crawling (§3). ('meta' is WGSL-reserved;
//                TS layout.ts calls this lane group "meta"; bytes identical)
//   quality      (maxBounces, accumN, jitter, pad) as u32
struct Frame {
  origin: vec4f,
  right: vec4f,
  up: vec4f,
  forward: vec4f,
  resolution: vec4f,
  info: vec4u,
  quality: vec4u,
}

@group(0) @binding(0) var<uniform> frame: Frame;

// Primitive record — 80-byte stride, layout owned by src/gpu/layout.ts:
//   info = (kind, materialIdx, flags, pad)
//   PLANE   data0 = (normal.xyz, d)
//   SPHERE  data0 = (center.xyz, radius)
//   BOX     data0 = (min.xyz, 0)          data1 = (max.xyz, 0)
//   QUAD    data0 = (center.xyz, 0)       data1 = quat   data2 = (halfX, halfY, 0, 0)
//   DISC    data0 = (center.xyz, radius)  data1 = quat
//   CAPSULE data0 = (a.xyz, radius)       data1 = (b.xyz, 0)
struct Prim {
  info: vec4u,
  data0: vec4f,
  data1: vec4f,
  data2: vec4f,
  data3: vec4f,
}

@group(1) @binding(0) var<storage, read> prims: array<Prim>;

// Material record — 48-byte stride, layout owned by src/gpu/layout.ts:
//   albedoRoughness = (albedo.rgb, roughness)
//   emissive        = (emissive.rgb, emissiveStrength)
//   params          = (metallic, reserved, reserved, reserved)
struct Material {
  albedoRoughness: vec4f,
  emissive: vec4f,
  params: vec4f,
}

@group(1) @binding(1) var<storage, read> materials: array<Material>;

// Light list: (count, primIdx0, primIdx1, primIdx2) — lights ARE emissive
// prims (Feature 06 R2).
@group(1) @binding(2) var<uniform> lights: vec4u;

// Function-local structs may use vec3f freely — the vec4-only rule applies
// to buffer-visible layouts, not WGSL locals.
struct Ray {
  origin: vec3f,
  dir: vec3f,
}

struct HitInfo {
  hit: bool,
  t: f32,
  normal: vec3f,
}

fn missInfo() -> HitInfo {
  return HitInfo(false, MAX_RAY_DIST, vec3f(0.0));
}

// Primary ray generation (REQUIREMENTS §6) with the FIXED y-flip convention:
//   ndcY = 1 − 2·(py + sub)/h, sub = 0.5 at pixel center
// Identical formula in src (CPU) — decided once, forever. subX/subY allow
// jittered AA while accumulating (F07).
fn cameraRaySub(px: f32, py: f32, subX: f32, subY: f32) -> Ray {
  let ndcX = 2.0 * (px + subX) * frame.resolution.z - 1.0;
  let ndcY = 1.0 - 2.0 * (py + subY) * frame.resolution.w;
  let tanHalf = frame.origin.w;
  let aspect = frame.right.w;
  let dir = normalize(
    frame.forward.xyz
      + ndcX * tanHalf * aspect * frame.right.xyz
      + ndcY * tanHalf * frame.up.xyz,
  );
  return Ray(frame.origin.xyz, dir);
}

fn cameraRay(px: f32, py: f32) -> Ray {
  return cameraRaySub(px, py, 0.5, 0.5);
}

// --- RNG: PCG hash seeded by (pixelIndex, frameIndex) (F07 R3) --------------

fn pcgHash(v: u32) -> u32 {
  let state = v * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn rngInit(pixelIdx: u32, frameIdx: u32) -> u32 {
  // Both pixel and frame folded through the hash — weak mixing causes
  // correlation banding (risk #9).
  return pcgHash(pixelIdx ^ pcgHash(frameIdx + 0x9e3779b9u));
}

/** Advance the state and return a uniform float in [0, 1). */
fn rngNext(state: ptr<function, u32>) -> f32 {
  *state = *state * 747796405u + 2891336453u;
  let s = *state;
  let word = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return f32((word >> 22u) ^ word) * (1.0 / 4294967296.0);
}

// Rotate v by unit quaternion q — port of src/math/quat.ts quatRotate
// (component order x,y,z,w matches the TS serialization).
fn quatRotate(q: vec4f, v: vec3f) -> vec3f {
  let t = 2.0 * cross(q.xyz, v);
  return v + q.w * t + cross(q.xyz, t);
}

fn quatRotateInv(q: vec4f, v: vec3f) -> vec3f {
  return quatRotate(vec4f(-q.xyz, q.w), v);
}

// Flip the geometric normal so dot(N, rayDir) < 0 — port of finalizeHit().
fn faceNormal(outward: vec3f, rayDir: vec3f) -> vec3f {
  if (dot(outward, rayDir) > 0.0) {
    return -outward;
  }
  return outward;
}

// NaN-suppressing min/max — exact port of the TS ternaries minSafe/maxSafe
// (a NaN first argument loses; comparisons with NaN are false).
fn minSafe(a: f32, b: f32) -> f32 {
  return select(b, a, a < b);
}
fn maxSafe(a: f32, b: f32) -> f32 {
  return select(b, a, a > b);
}

// --- Intersections (port of src/core/intersect.ts) --------------------------

// intersectPlane: plane dot(N, P) = d.
fn intersectPlane(ray: Ray, n: vec3f, d: f32, tMin: f32, tMax: f32) -> HitInfo {
  let denom = dot(n, ray.dir);
  if (denom == 0.0) {
    return missInfo();
  }
  let t = (d - dot(n, ray.origin)) / denom;
  if (t <= tMin || t > tMax) {
    return missInfo();
  }
  return HitInfo(true, t, faceNormal(n, ray.dir));
}

// sphereRoots: numerically stable quadratic (q = −(b + sign(b)·√disc);
// roots q and c/q). Returns vec2f(tNear, tFar); .x > .y signals "no roots"
// (WGSL has no nullable returns).
fn sphereRoots(ray: Ray, center: vec3f, radius: f32) -> vec2f {
  let oc = ray.origin - center;
  let b = dot(oc, ray.dir);
  let c = dot(oc, oc) - radius * radius;
  let disc = b * b - c;
  if (disc < 0.0) {
    return vec2f(1.0, -1.0); // no roots sentinel
  }
  let sq = sqrt(disc);
  var q: f32;
  if (b > 0.0) {
    q = -(b + sq);
  } else {
    q = -(b - sq);
  }
  if (q == 0.0) {
    return vec2f(0.0, 0.0);
  }
  let t0 = q;
  let t1 = c / q;
  return vec2f(min(t0, t1), max(t0, t1));
}

fn intersectSphere(ray: Ray, center: vec3f, radius: f32, tMin: f32, tMax: f32) -> HitInfo {
  let roots = sphereRoots(ray, center, radius);
  if (roots.x > roots.y) {
    return missInfo();
  }
  var t: f32;
  if (roots.x > tMin && roots.x <= tMax) {
    t = roots.x;
  } else if (roots.y > tMin && roots.y <= tMax) {
    t = roots.y;
  } else {
    return missInfo();
  }
  let p = ray.origin + t * ray.dir;
  let outward = (p - center) / radius;
  return HitInfo(true, t, faceNormal(outward, ray.dir));
}

// intersectBox: robust slab method (inf-safe min/max form; NaN from
// 0·∞ on exact-boundary axis-parallel rays loses in minSafe/maxSafe).
fn intersectBox(ray: Ray, bmin: vec3f, bmax: vec3f, tMin: f32, tMax: f32) -> HitInfo {
  var tEnter = -MAX_RAY_DIST * 1e6;
  var tExit = MAX_RAY_DIST * 1e6;
  var enterAxis = 0;
  var exitAxis = 0;

  {
    let inv = 1.0 / ray.dir.x;
    let t1 = (bmin.x - ray.origin.x) * inv;
    let t2 = (bmax.x - ray.origin.x) * inv;
    let tN = minSafe(t1, t2);
    let tF = maxSafe(t1, t2);
    if (tN > tEnter) {
      tEnter = tN;
      enterAxis = 0;
    }
    if (tF < tExit) {
      tExit = tF;
      exitAxis = 0;
    }
  }
  {
    let inv = 1.0 / ray.dir.y;
    let t1 = (bmin.y - ray.origin.y) * inv;
    let t2 = (bmax.y - ray.origin.y) * inv;
    let tN = minSafe(t1, t2);
    let tF = maxSafe(t1, t2);
    if (tN > tEnter) {
      tEnter = tN;
      enterAxis = 1;
    }
    if (tF < tExit) {
      tExit = tF;
      exitAxis = 1;
    }
  }
  {
    let inv = 1.0 / ray.dir.z;
    let t1 = (bmin.z - ray.origin.z) * inv;
    let t2 = (bmax.z - ray.origin.z) * inv;
    let tN = minSafe(t1, t2);
    let tF = maxSafe(t1, t2);
    if (tN > tEnter) {
      tEnter = tN;
      enterAxis = 2;
    }
    if (tF < tExit) {
      tExit = tF;
      exitAxis = 2;
    }
  }

  if (tEnter > tExit) {
    return missInfo();
  }

  var t: f32;
  var axis: i32;
  var entering: bool;
  if (tEnter > tMin && tEnter <= tMax) {
    t = tEnter;
    axis = enterAxis;
    entering = true;
  } else if (tExit > tMin && tExit <= tMax) {
    t = tExit;
    axis = exitAxis;
    entering = false;
  } else {
    return missInfo();
  }

  var dAxis: f32;
  if (axis == 0) {
    dAxis = ray.dir.x;
  } else if (axis == 1) {
    dAxis = ray.dir.y;
  } else {
    dAxis = ray.dir.z;
  }
  var s = sign(dAxis);
  if (entering) {
    s = -s;
  }
  var outward = vec3f(0.0);
  if (axis == 0) {
    outward.x = s;
  } else if (axis == 1) {
    outward.y = s;
  } else {
    outward.z = s;
  }
  return HitInfo(true, t, faceNormal(outward, ray.dir));
}

// intersectQuad: rectangle in object-local XY plane (normal +Z), ray
// transformed to local space via inverse quaternion.
fn intersectQuad(
  ray: Ray,
  center: vec3f,
  rotation: vec4f,
  halfX: f32,
  halfY: f32,
  tMin: f32,
  tMax: f32,
) -> HitInfo {
  let ol = quatRotateInv(rotation, ray.origin - center);
  let dl = quatRotateInv(rotation, ray.dir);
  if (dl.z == 0.0) {
    return missInfo();
  }
  let t = -ol.z / dl.z;
  if (t <= tMin || t > tMax) {
    return missInfo();
  }
  let px = ol.x + t * dl.x;
  let py = ol.y + t * dl.y;
  if (abs(px) > halfX || abs(py) > halfY) {
    return missInfo();
  }
  let outward = quatRotate(rotation, vec3f(0.0, 0.0, 1.0));
  return HitInfo(true, t, faceNormal(outward, ray.dir));
}

// intersectDisc: same local-space convention as quad, radial extent test.
fn intersectDisc(
  ray: Ray,
  center: vec3f,
  rotation: vec4f,
  radius: f32,
  tMin: f32,
  tMax: f32,
) -> HitInfo {
  let ol = quatRotateInv(rotation, ray.origin - center);
  let dl = quatRotateInv(rotation, ray.dir);
  if (dl.z == 0.0) {
    return missInfo();
  }
  let t = -ol.z / dl.z;
  if (t <= tMin || t > tMax) {
    return missInfo();
  }
  let px = ol.x + t * dl.x;
  let py = ol.y + t * dl.y;
  if (px * px + py * py > radius * radius) {
    return missInfo();
  }
  let outward = quatRotate(rotation, vec3f(0.0, 0.0, 1.0));
  return HitInfo(true, t, faceNormal(outward, ray.dir));
}

// intersectCapsule: infinite-cylinder quadratic with axis clamp + cap
// spheres. The CPU's candidate loops are manually UNROLLED here (WGSL has
// no dynamic array iteration) — semantics are identical.
fn intersectCapsule(
  ray: Ray,
  capA: vec3f,
  capB: vec3f,
  radius: f32,
  tMin: f32,
  tMax: f32,
) -> HitInfo {
  let ba = capB - capA;
  let oa = ray.origin - capA;
  let baba = dot(ba, ba);
  let bard = dot(ba, ray.dir);
  let baoa = dot(ba, oa);
  let rdoa = dot(ray.dir, oa);
  let oaoa = dot(oa, oa);

  var bestT = MAX_RAY_DIST * 1e6;
  var bestOutward = vec3f(0.0);
  var found = false;

  // Cylinder body (skip when the ray is parallel to the axis: A ≈ 0).
  let A = baba - bard * bard;
  if (A > 1e-12 * baba) {
    let B = baba * rdoa - baoa * bard;
    let C = baba * oaoa - baoa * baoa - radius * radius * baba;
    let H = B * B - A * C;
    if (H >= 0.0) {
      let sq = sqrt(H);
      // candidate 1: (-B - sq) / A
      {
        let t = (-B - sq) / A;
        if (t > tMin && t <= tMax && t < bestT) {
          let y = baoa + t * bard;
          if (y >= 0.0 && y <= baba) {
            let p = ray.origin + t * ray.dir;
            let axisPoint = capA + ba * (y / baba);
            bestT = t;
            bestOutward = (p - axisPoint) / radius;
            found = true;
          }
        }
      }
      // candidate 2: (-B + sq) / A
      {
        let t = (-B + sq) / A;
        if (t > tMin && t <= tMax && t < bestT) {
          let y = baoa + t * bard;
          if (y >= 0.0 && y <= baba) {
            let p = ray.origin + t * ray.dir;
            let axisPoint = capA + ba * (y / baba);
            bestT = t;
            bestOutward = (p - axisPoint) / radius;
            found = true;
          }
        }
      }
    }
  }

  // Cap sphere at A — accept only hits beyond the segment start.
  {
    let roots = sphereRoots(ray, capA, radius);
    if (roots.x <= roots.y) {
      // root 1
      {
        let t = roots.x;
        if (t > tMin && t <= tMax && t < bestT) {
          let p = ray.origin + t * ray.dir;
          if (dot(p - capA, ba) <= 0.0) {
            bestT = t;
            bestOutward = (p - capA) / radius;
            found = true;
          }
        }
      }
      // root 2
      {
        let t = roots.y;
        if (t > tMin && t <= tMax && t < bestT) {
          let p = ray.origin + t * ray.dir;
          if (dot(p - capA, ba) <= 0.0) {
            bestT = t;
            bestOutward = (p - capA) / radius;
            found = true;
          }
        }
      }
    }
  }

  // Cap sphere at B — accept only hits beyond the segment end.
  {
    let roots = sphereRoots(ray, capB, radius);
    if (roots.x <= roots.y) {
      // root 1
      {
        let t = roots.x;
        if (t > tMin && t <= tMax && t < bestT) {
          let p = ray.origin + t * ray.dir;
          if (dot(p - capB, ba) >= 0.0) {
            bestT = t;
            bestOutward = (p - capB) / radius;
            found = true;
          }
        }
      }
      // root 2
      {
        let t = roots.y;
        if (t > tMin && t <= tMax && t < bestT) {
          let p = ray.origin + t * ray.dir;
          if (dot(p - capB, ba) >= 0.0) {
            bestT = t;
            bestOutward = (p - capB) / radius;
            found = true;
          }
        }
      }
    }
  }

  if (!found) {
    return missInfo();
  }
  return HitInfo(true, bestT, faceNormal(bestOutward, ray.dir));
}

// --- Scene traversal ---------------------------------------------------------

// Dispatch one primitive record — port of intersectPrimitive().
fn intersectPrim(ray: Ray, i: u32, tMin: f32, tMax: f32) -> HitInfo {
  let p = prims[i];
  let kind = p.info.x;
  switch kind {
    case 0u: { // KIND_PLANE
      return intersectPlane(ray, p.data0.xyz, p.data0.w, tMin, tMax);
    }
    case 1u: { // KIND_SPHERE
      return intersectSphere(ray, p.data0.xyz, p.data0.w, tMin, tMax);
    }
    case 2u: { // KIND_BOX
      return intersectBox(ray, p.data0.xyz, p.data1.xyz, tMin, tMax);
    }
    case 3u: { // KIND_QUAD
      return intersectQuad(ray, p.data0.xyz, p.data1, p.data2.x, p.data2.y, tMin, tMax);
    }
    case 4u: { // KIND_DISC
      return intersectDisc(ray, p.data0.xyz, p.data1, p.data0.w, tMin, tMax);
    }
    case 5u: { // KIND_CAPSULE
      return intersectCapsule(ray, p.data0.xyz, p.data1.xyz, p.data0.w, tMin, tMax);
    }
    default: {
      return missInfo();
    }
  }
}

struct SceneHit {
  hit: bool,
  t: f32,
  normal: vec3f,
  primIndex: u32,
}

const NO_EXCLUDE: u32 = 0xffffffffu;

// Nearest hit over the live primitive list — port of nearestHit(). The
// running best.t is passed as tMax exactly like the CPU side. excludeIdx
// lets shadow rays skip the light primitive itself (render-only logic, not
// part of the §5.4 paired kernel).
fn sceneNearestHitEx(ray: Ray, tMin: f32, tMaxIn: f32, excludeIdx: u32) -> SceneHit {
  var best = SceneHit(false, tMaxIn, vec3f(0.0), 0u);
  let n = frame.info.x;
  for (var i = 0u; i < n; i++) {
    if (i == excludeIdx) {
      continue;
    }
    var localMax = tMaxIn;
    if (best.hit) {
      localMax = best.t;
    }
    let h = intersectPrim(ray, i, tMin, localMax);
    if (h.hit) {
      best = SceneHit(true, h.t, h.normal, i);
    }
  }
  // Beam capsules live in the reserved tail region (F08) — display-only
  // geometry, but it occludes/reflects like everything else.
  let nb = frame.info.w;
  for (var j = 0u; j < nb; j++) {
    let idx = BEAM_SLOT_START + j;
    if (idx == excludeIdx) {
      continue;
    }
    var localMax = tMaxIn;
    if (best.hit) {
      localMax = best.t;
    }
    let h = intersectPrim(ray, idx, tMin, localMax);
    if (h.hit) {
      best = SceneHit(true, h.t, h.normal, idx);
    }
  }
  return best;
}

fn sceneNearestHit(ray: Ray, tMin: f32, tMaxIn: f32) -> SceneHit {
  return sceneNearestHitEx(ray, tMin, tMaxIn, NO_EXCLUDE);
}

// Representative center point of a primitive (deterministic light sampling
// while moving; the area-sampled variant below converges to soft shadows
// while accumulating).
fn primCenter(i: u32) -> vec3f {
  let p = prims[i];
  let kind = p.info.x;
  if (kind == KIND_BOX || kind == KIND_CAPSULE) {
    return 0.5 * (p.data0.xyz + p.data1.xyz);
  }
  // sphere / quad / disc store their center in data0.xyz. Planes are not
  // valid lights.
  return p.data0.xyz;
}

// Jittered area sample on a light primitive (quad/disc supported; everything
// else falls back to its center). r1/r2 are uniform [0,1) randoms.
fn lightSamplePoint(i: u32, r1: f32, r2: f32) -> vec3f {
  let p = prims[i];
  let kind = p.info.x;
  if (kind == KIND_QUAD) {
    let lx = quatRotate(p.data1, vec3f(1.0, 0.0, 0.0));
    let ly = quatRotate(p.data1, vec3f(0.0, 1.0, 0.0));
    let u = (r1 * 2.0 - 1.0) * p.data2.x;
    let v = (r2 * 2.0 - 1.0) * p.data2.y;
    return p.data0.xyz + u * lx + v * ly;
  }
  if (kind == KIND_DISC) {
    let lx = quatRotate(p.data1, vec3f(1.0, 0.0, 0.0));
    let ly = quatRotate(p.data1, vec3f(0.0, 1.0, 0.0));
    let r = sqrt(r1) * p.data0.w;
    let theta = r2 * 6.28318530718;
    return p.data0.xyz + r * cos(theta) * lx + r * sin(theta) * ly;
  }
  return primCenter(i);
}

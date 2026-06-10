// common.wgsl — shared constants, structs, ray generation, intersections.
//
// ⚠ CONSTANTS MIRRORED VERBATIM from src/core/constants.ts (REQUIREMENTS
// §5.3). Any change there must be applied here in the same commit.
//
// ⚠ PAIRING RULE (REQUIREMENTS §5.4): the intersection functions below are a
// line-by-line port of src/core/intersect.ts. Any edit to either side
// requires the matching edit on the other side + a parity-spec re-run.

const EPS_T: f32 = 1e-4;
const EPS_OFFSET: f32 = 1e-3;
const MAX_RAY_DIST: f32 = 1000.0;

// Frame/camera uniform — byte layout owned by src/gpu/layout.ts (vec4-only:
// vec3 and bare scalars are BANNED in GPU-visible structs, REQUIREMENTS §5.1).
//   origin.xyz     camera position      origin.w  tan(fovY/2)
//   right.xyz      camera right         right.w   aspect (w/h)
//   up.xyz         camera up            up.w      renderMode (as f32)
//   forward.xyz    camera forward       forward.w time (seconds)
//   resolution     (w, h, 1/w, 1/h) of the trace target
struct Frame {
  origin: vec4f,
  right: vec4f,
  up: vec4f,
  forward: vec4f,
  resolution: vec4f,
}

@group(0) @binding(0) var<uniform> frame: Frame;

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
//   ndcY = 1 − 2·(py + 0.5)/h
// Identical formula in src (CPU) — decided here once, forever.
fn cameraRay(px: f32, py: f32) -> Ray {
  let ndcX = 2.0 * (px + 0.5) * frame.resolution.z - 1.0;
  let ndcY = 1.0 - 2.0 * (py + 0.5) * frame.resolution.w;
  let tanHalf = frame.origin.w;
  let aspect = frame.right.w;
  let dir = normalize(
    frame.forward.xyz
      + ndcX * tanHalf * aspect * frame.right.xyz
      + ndcY * tanHalf * frame.up.xyz,
  );
  return Ray(frame.origin.xyz, dir);
}

// Flip the geometric normal so dot(N, rayDir) < 0 — port of finalizeHit().
fn faceNormal(outward: vec3f, rayDir: vec3f) -> vec3f {
  if (dot(outward, rayDir) > 0.0) {
    return -outward;
  }
  return outward;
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

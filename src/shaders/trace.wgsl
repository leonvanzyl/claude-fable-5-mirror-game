// trace.wgsl — compute entry. Feature 03: HARDCODED scene (pipeline plumbing
// is validated in isolation; the scene storage buffer is Feature 04's
// separate failure domain).
//
// Output is a WRITE-ONLY rgba16float storage texture: core WebGPU forbids
// read_write storage textures for this format (REQUIREMENTS §3) and the
// canvas itself is never storage-bindable — the blit pass presents it.

@group(2) @binding(0) var outTex: texture_storage_2d<rgba16float, write>;

// Hardcoded F03 scene — three asymmetric spheres + ground plane y=0.
// Duplicated in tests/e2e/first-image.spec.ts for CPU-side probe tracing.
const SPHERE_A_CENTER = vec3f(-1.6, 1.0, 0.0);
const SPHERE_A_RADIUS: f32 = 1.0;
const SPHERE_B_CENTER = vec3f(0.4, 0.5, 1.2);
const SPHERE_B_RADIUS: f32 = 0.5;
const SPHERE_C_CENTER = vec3f(1.7, 1.9, -1.4);
const SPHERE_C_RADIUS: f32 = 0.85;

const SKY_HORIZON = vec3f(0.92, 0.88, 0.82);
const SKY_ZENITH = vec3f(0.25, 0.45, 0.85);

fn skyColor(dir: vec3f) -> vec3f {
  let t = clamp(dir.y, 0.0, 1.0);
  return mix(SKY_HORIZON, SKY_ZENITH, t);
}

fn traceScene(ray: Ray) -> HitInfo {
  var best = missInfo();
  var tMax = MAX_RAY_DIST;

  let plane = intersectPlane(ray, vec3f(0.0, 1.0, 0.0), 0.0, EPS_T, tMax);
  if (plane.hit) {
    best = plane;
    tMax = plane.t;
  }
  let sa = intersectSphere(ray, SPHERE_A_CENTER, SPHERE_A_RADIUS, EPS_T, tMax);
  if (sa.hit) {
    best = sa;
    tMax = sa.t;
  }
  let sb = intersectSphere(ray, SPHERE_B_CENTER, SPHERE_B_RADIUS, EPS_T, tMax);
  if (sb.hit) {
    best = sb;
    tMax = sb.t;
  }
  let sc = intersectSphere(ray, SPHERE_C_CENTER, SPHERE_C_RADIUS, EPS_T, tMax);
  if (sc.hit) {
    best = sc;
    tMax = sc.t;
  }
  return best;
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let dims = textureDimensions(outTex);
  if (gid.x >= dims.x || gid.y >= dims.y) {
    return;
  }

  let ray = cameraRay(f32(gid.x), f32(gid.y));
  let hit = traceScene(ray);

  var color: vec3f;
  if (hit.hit) {
    // Normals as RGB: validates intersection + normal math at a glance.
    color = hit.normal * 0.5 + vec3f(0.5);
  } else {
    color = skyColor(ray.dir);
  }

  textureStore(outTex, vec2i(gid.xy), vec4f(color, 1.0));
}

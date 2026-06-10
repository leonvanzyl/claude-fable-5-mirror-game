// trace.wgsl — compute entry. Feature 06: materials, Lambert direct lighting
// with shadow rays toward emissive prims, ambient floor, render modes 0-5.
//
// Output is a WRITE-ONLY rgba16float storage texture holding LINEAR HDR;
// tonemap + gamma live in the blit pass (REQUIREMENTS §3).

@group(2) @binding(0) var outTex: texture_storage_2d<rgba16float, write>;

const PI: f32 = 3.14159265358979;
// Small constant ambient floor (REQUIREMENTS §6 lighting model).
const AMBIENT: f32 = 0.03;

const SKY_HORIZON = vec3f(0.20, 0.19, 0.18);
const SKY_ZENITH = vec3f(0.05, 0.09, 0.17);
// Hit-t grayscale normalization span (mode 3).
const HIT_T_SPAN: f32 = 30.0;

fn skyColor(dir: vec3f) -> vec3f {
  let t = clamp(dir.y, 0.0, 1.0);
  return mix(SKY_HORIZON, SKY_ZENITH, t);
}

// Flat per-object color for prim-ID mode: golden-ratio hue wheel → RGB.
fn primIdColor(i: u32) -> vec3f {
  let hue = fract(f32(i) * 0.61803398875 + 0.137);
  let h6 = hue * 6.0;
  let r = clamp(abs(h6 - 3.0) - 1.0, 0.0, 1.0);
  let g = clamp(2.0 - abs(h6 - 2.0), 0.0, 1.0);
  let b = clamp(2.0 - abs(h6 - 4.0), 0.0, 1.0);
  return vec3f(r, g, b) * 0.85 + vec3f(0.1);
}

fn lightIndexAt(i: u32) -> u32 {
  if (i == 0u) {
    return lights.y;
  }
  if (i == 1u) {
    return lights.z;
  }
  return lights.w;
}

// Lambert direct lighting: albedo/π · max(0,N·L) · radiance · 1/d² ·
// visibility, one shadow ray per light from the EPS_OFFSET-shifted origin.
// Deterministic center-point sampling this feature (jittered area sampling
// arrives with accumulation in F07).
fn directLight(p: vec3f, n: vec3f, albedo: vec3f, selfIdx: u32) -> vec3f {
  var sum = vec3f(0.0);
  let count = lights.x;
  for (var li = 0u; li < count; li++) {
    let lightIdx = lightIndexAt(li);
    if (lightIdx == selfIdx) {
      continue;
    }
    let lc = primCenter(lightIdx);
    let toLight = lc - p;
    let d2 = dot(toLight, toLight);
    let d = sqrt(d2);
    let l = toLight / d;
    let ndotl = dot(n, l);
    if (ndotl <= 0.0) {
      continue;
    }
    // Shadow ray: exclude the light prim itself; cap tMax short of the
    // light so geometry BEHIND the light can never occlude.
    let shadowOrigin = p + n * EPS_OFFSET;
    let sh = sceneNearestHitEx(Ray(shadowOrigin, l), EPS_T, d - EPS_OFFSET, lightIdx);
    if (sh.hit) {
      continue;
    }
    let lightMat = materials[prims[lightIdx].info.y];
    let radiance = lightMat.emissive.rgb * lightMat.emissive.w;
    sum += albedo / PI * ndotl * radiance / d2;
  }
  return sum;
}

fn shade(ray: Ray, hit: SceneHit) -> vec3f {
  let mode = frame.info.y;
  if (!hit.hit) {
    // Miss: sky in beauty/normals modes, black in analytic debug modes.
    if (mode == MODE_BEAUTY || mode == MODE_NORMALS) {
      return skyColor(ray.dir);
    }
    return vec3f(0.0);
  }

  if (mode == MODE_NORMALS) {
    return hit.normal * 0.5 + vec3f(0.5);
  }
  if (mode == MODE_PRIM_ID) {
    return primIdColor(hit.primIndex);
  }
  if (mode == MODE_HIT_T) {
    return vec3f(clamp(hit.t / HIT_T_SPAN, 0.0, 1.0));
  }

  let prim = prims[hit.primIndex];
  let mat = materials[prim.info.y];
  let albedo = mat.albedoRoughness.rgb;

  if (mode == MODE_ALBEDO) {
    return albedo;
  }

  let p = ray.origin + hit.t * ray.dir;
  let direct = directLight(p, hit.normal, albedo, hit.primIndex);

  if (mode == MODE_DIRECT) {
    // The honest view: direct term only, no ambient, no emission. The blit
    // passes debug modes through untonemapped.
    return direct;
  }

  // MODE_BEAUTY: emission + ambient floor + direct.
  let emission = mat.emissive.rgb * mat.emissive.w;
  return emission + AMBIENT * albedo + direct;
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let dims = textureDimensions(outTex);
  if (gid.x >= dims.x || gid.y >= dims.y) {
    return;
  }

  let ray = cameraRay(f32(gid.x), f32(gid.y));
  let hit = sceneNearestHit(ray, EPS_T, MAX_RAY_DIST);
  let color = shade(ray, hit);

  textureStore(outTex, vec2i(gid.xy), vec4f(color, 1.0));
}

// trace.wgsl — compute entry. Feature 04: primitives come from the scene
// storage buffer (group 1); render modes 1/2/3 selectable via frame.info.y.
//
// Output is a WRITE-ONLY rgba16float storage texture: core WebGPU forbids
// read_write storage textures for this format (REQUIREMENTS §3) and the
// canvas itself is never storage-bindable — the blit pass presents it.

@group(2) @binding(0) var outTex: texture_storage_2d<rgba16float, write>;

const SKY_HORIZON = vec3f(0.92, 0.88, 0.82);
const SKY_ZENITH = vec3f(0.25, 0.45, 0.85);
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

fn shade(ray: Ray, hit: SceneHit) -> vec3f {
  let mode = frame.info.y;
  if (!hit.hit) {
    // Miss: sky in normals/beauty modes, black in analytic debug modes.
    if (mode == MODE_PRIM_ID || mode == MODE_HIT_T) {
      return vec3f(0.0);
    }
    return skyColor(ray.dir);
  }
  if (mode == MODE_PRIM_ID) {
    return primIdColor(hit.primIndex);
  }
  if (mode == MODE_HIT_T) {
    return vec3f(clamp(hit.t / HIT_T_SPAN, 0.0, 1.0));
  }
  // MODE_NORMALS (and every not-yet-implemented mode): normals as RGB.
  return hit.normal * 0.5 + vec3f(0.5);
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

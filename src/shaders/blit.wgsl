// blit.wgsl — fullscreen triangle (3 vertices, no vertex buffer) presenting
// the trace output to the canvas. This pass is MANDATORY: the preferred
// canvas format (bgra8unorm on Windows) is not storage-bindable, so compute
// can never write the canvas directly (REQUIREMENTS §3).
//
// Feature 06: beauty mode gets ACES-approx tonemap + gamma 2.2; debug render
// modes pass through untouched (their values are already display-ready).

struct VsOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vsMain(@builtin(vertex_index) vi: u32) -> VsOut {
  // Oversized triangle covering the viewport: (-1,-1), (3,-1), (-1,3).
  var positions = array<vec2f, 3>(
    vec2f(-1.0, -1.0),
    vec2f(3.0, -1.0),
    vec2f(-1.0, 3.0),
  );
  let p = positions[vi];
  var out: VsOut;
  out.pos = vec4f(p, 0.0, 1.0);
  // Clip-space top (y=+1) maps to texel row 0 — matches the trace pass
  // convention (gid.y = 0 is the top of the image).
  out.uv = vec2f((p.x + 1.0) * 0.5, (1.0 - p.y) * 0.5);
  return out;
}

@group(0) @binding(0) var srcTex: texture_2d<f32>;
// (renderMode as f32, grainSeed as f32, unused, unused) — layout.ts.
// grainSeed is the frame's rngFrame: FROZEN (0) while moving or when
// accumulation is disabled, so golden captures stay deterministic.
@group(0) @binding(1) var<uniform> blitParams: vec4f;

// Subtle polish constants (F10 R3) — beauty mode only.
const VIGNETTE_STRENGTH: f32 = 0.32;
const GRAIN_AMPLITUDE: f32 = 0.0085;

// Narkowicz ACES filmic approximation.
fn acesTonemap(x: vec3f) -> vec3f {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
}

fn grainHash(p: vec2f, seed: f32) -> f32 {
  let h = dot(p, vec2f(127.1, 311.7)) + seed * 53.731;
  return fract(sin(h) * 43758.5453) - 0.5;
}

@fragment
fn fsMain(in: VsOut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(srcTex));
  let coord = vec2i(clamp(in.uv * dims, vec2f(0.0), dims - 1.0));
  let hdr = textureLoad(srcTex, coord, 0).rgb;

  let mode = u32(blitParams.x + 0.5);
  if (mode == 0u) {
    // Beauty: linear HDR → ACES → gamma 2.2 (canvas format is non-sRGB).
    var mapped = pow(acesTonemap(hdr), vec3f(1.0 / 2.2));
    // Vignette: gentle radial falloff.
    let centered = in.uv - vec2f(0.5);
    let vig = 1.0 - VIGNETTE_STRENGTH * smoothstep(0.25, 0.72, dot(centered, centered));
    mapped *= vig;
    // Film grain: deterministic per (pixel, grainSeed).
    mapped += vec3f(grainHash(in.uv * dims, blitParams.y) * GRAIN_AMPLITUDE);
    return vec4f(clamp(mapped, vec3f(0.0), vec3f(1.0)), 1.0);
  }
  // Debug modes are already display-ready [0,1] values — no polish applied.
  return vec4f(clamp(hdr, vec3f(0.0), vec3f(1.0)), 1.0);
}

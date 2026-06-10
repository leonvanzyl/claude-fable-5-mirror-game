// blit.wgsl — fullscreen triangle (3 vertices, no vertex buffer) presenting
// the trace output to the canvas. This pass is MANDATORY: the preferred
// canvas format (bgra8unorm on Windows) is not storage-bindable, so compute
// can never write the canvas directly (REQUIREMENTS §3).
//
// Feature 03: plain pass-through (the trace output is already display-ready
// normals/sky in [0,1]). Tonemap + gamma arrive with HDR lighting (F06/F07).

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

@fragment
fn fsMain(in: VsOut) -> @location(0) vec4f {
  let dims = vec2f(textureDimensions(srcTex));
  let coord = vec2i(clamp(in.uv * dims, vec2f(0.0), dims - 1.0));
  return vec4f(textureLoad(srcTex, coord, 0).rgb, 1.0);
}

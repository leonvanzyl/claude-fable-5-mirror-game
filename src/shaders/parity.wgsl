// parity.wgsl — GPU side of the GPU↔CPU parity harness (Feature 04).
// Writes (primId, t) per pixel into a storage BUFFER (buffers dodge the
// 256-byte bytesPerRow texture-readback alignment rules). Dev-mode only.
//
// primId is written as f32: hit index, or -1.0 on miss.

@group(2) @binding(0) var<storage, read_write> parityOut: array<vec2f>;

@compute @workgroup_size(8, 8)
fn parityMain(@builtin(global_invocation_id) gid: vec3u) {
  let w = u32(frame.resolution.x);
  let h = u32(frame.resolution.y);
  if (gid.x >= w || gid.y >= h) {
    return;
  }

  let ray = cameraRay(f32(gid.x), f32(gid.y));
  let hit = sceneNearestHit(ray, EPS_T, MAX_RAY_DIST);

  var primId = -1.0;
  var t = -1.0;
  if (hit.hit) {
    primId = f32(hit.primIndex);
    t = hit.t;
  }
  parityOut[gid.y * w + gid.x] = vec2f(primId, t);
}

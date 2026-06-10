/**
 * THE single TS↔WGSL byte-layout contract (REQUIREMENTS §5.1). Every byte
 * offset of every GPU-visible struct lives HERE and only here, mirrored as
 * comments in the WGSL. vec3 and bare scalars are BANNED in GPU-visible
 * structs — vec4/mat4x4 only.
 *
 * Feature 03 seeds the Frame uniform; the scene/material/light layouts land
 * in Feature 04.
 */
import type { Vec3 } from '../math/vec3'

// --- Frame/camera uniform (group 0, binding 0) ------------------------------
// struct Frame {            // offset (bytes)
//   origin: vec4f,          //   0  xyz camera position, w tan(fovY/2)
//   right: vec4f,           //  16  xyz right,           w aspect (w/h)
//   up: vec4f,              //  32  xyz up,              w renderMode (f32)
//   forward: vec4f,         //  48  xyz forward,         w time (seconds)
//   resolution: vec4f,      //  64  (w, h, 1/w, 1/h)
// }                         // total 80
export const FRAME_UNIFORM_SIZE = 80
export const FRAME_UNIFORM_FLOATS = FRAME_UNIFORM_SIZE / 4

export interface CameraBasis {
  position: Vec3
  right: Vec3
  up: Vec3
  forward: Vec3
  /** tan(fovY / 2) */
  tanHalfFov: number
  aspect: number
}

export interface FrameState {
  camera: CameraBasis
  width: number
  height: number
  renderMode: number
  timeSeconds: number
}

/** Serialize the frame uniform into a FRAME_UNIFORM_FLOATS-long array. */
export function writeFrameUniform(out: Float32Array, f: FrameState): void {
  const c = f.camera
  out[0] = c.position.x
  out[1] = c.position.y
  out[2] = c.position.z
  out[3] = c.tanHalfFov
  out[4] = c.right.x
  out[5] = c.right.y
  out[6] = c.right.z
  out[7] = c.aspect
  out[8] = c.up.x
  out[9] = c.up.y
  out[10] = c.up.z
  out[11] = f.renderMode
  out[12] = c.forward.x
  out[13] = c.forward.y
  out[14] = c.forward.z
  out[15] = f.timeSeconds
  out[16] = f.width
  out[17] = f.height
  out[18] = 1 / f.width
  out[19] = 1 / f.height
}

/**
 * THE single TS↔WGSL byte-layout contract (REQUIREMENTS §5.1). Every byte
 * offset of every GPU-visible struct lives HERE and only here, mirrored as
 * comments in the WGSL. vec3 and bare scalars are BANNED in GPU-visible
 * structs — vec4/mat4x4 only. Byte-golden tested in tests/unit/layout.test.ts.
 */
import type { Vec3 } from '../math/vec3'
import type { Primitive } from '../core/intersect'

// --- Frame/camera uniform (group 0, binding 0) ------------------------------
// struct Frame {            // offset (bytes)
//   origin: vec4f,          //   0  xyz camera position, w tan(fovY/2)
//   right: vec4f,           //  16  xyz right,           w aspect (w/h)
//   up: vec4f,              //  32  xyz up,              w time (seconds)
//   forward: vec4f,         //  48  xyz forward,         w pad
//   resolution: vec4f,      //  64  (w, h, 1/w, 1/h)
//   meta: vec4u,            //  80  (primCount, renderMode, frameIndex, pad)
// }                         // total 96
export const FRAME_UNIFORM_SIZE = 96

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
  primCount: number
  frameIndex: number
}

/** Serialize the frame uniform into a FRAME_UNIFORM_SIZE-byte buffer. */
export function writeFrameUniform(out: ArrayBuffer, f: FrameState): void {
  const f32 = new Float32Array(out, 0, FRAME_UNIFORM_SIZE / 4)
  const u32 = new Uint32Array(out, 0, FRAME_UNIFORM_SIZE / 4)
  const c = f.camera
  f32[0] = c.position.x
  f32[1] = c.position.y
  f32[2] = c.position.z
  f32[3] = c.tanHalfFov
  f32[4] = c.right.x
  f32[5] = c.right.y
  f32[6] = c.right.z
  f32[7] = c.aspect
  f32[8] = c.up.x
  f32[9] = c.up.y
  f32[10] = c.up.z
  f32[11] = f.timeSeconds
  f32[12] = c.forward.x
  f32[13] = c.forward.y
  f32[14] = c.forward.z
  f32[15] = 0
  f32[16] = f.width
  f32[17] = f.height
  f32[18] = 1 / f.width
  f32[19] = 1 / f.height
  u32[20] = f.primCount
  u32[21] = f.renderMode
  u32[22] = f.frameIndex
  u32[23] = 0
}

// --- Primitive record (group 1, binding 0: array<Prim>) ---------------------
// struct Prim {             // offset (bytes)
//   meta: vec4u,            //   0  (kind, materialIdx, flags, pad)
//   data0: vec4f,           //  16
//   data1: vec4f,           //  32
//   data2: vec4f,           //  48
//   data3: vec4f,           //  64
// }                         // stride 80
//
// Data packing per kind:
//   PLANE   data0 = (normal.xyz, d)
//   SPHERE  data0 = (center.xyz, radius)
//   BOX     data0 = (min.xyz, 0)            data1 = (max.xyz, 0)
//   QUAD    data0 = (center.xyz, 0)         data1 = quat (x,y,z,w)
//           data2 = (halfX, halfY, 0, 0)
//   DISC    data0 = (center.xyz, radius)    data1 = quat (x,y,z,w)
//   CAPSULE data0 = (a.xyz, radius)         data1 = (b.xyz, 0)
export const PRIM_STRIDE_BYTES = 80
export const PRIM_STRIDE_WORDS = PRIM_STRIDE_BYTES / 4

/** Primitive budget incl. the 16-slot beam tail (REQUIREMENTS §9). */
export const PRIM_BUDGET = 80
export const BEAM_SLOT_COUNT = 16
/** First slot of the reserved beam-segment tail region. */
export const BEAM_SLOT_START = PRIM_BUDGET - BEAM_SLOT_COUNT
export const SCENE_BUFFER_SIZE = PRIM_BUDGET * PRIM_STRIDE_BYTES

// Primitive kind ids — mirrored in common.wgsl.
export const KIND_PLANE = 0
export const KIND_SPHERE = 1
export const KIND_BOX = 2
export const KIND_QUAD = 3
export const KIND_DISC = 4
export const KIND_CAPSULE = 5

export interface PrimRecordInput {
  prim: Primitive
  materialIdx: number
  flags: number
}

/**
 * Serialize one primitive record at `slot` into the scene buffer. The ONLY
 * place primitive bytes are written — SceneBuffer and tests both call this.
 */
export function writePrimRecord(out: ArrayBuffer, slot: number, input: PrimRecordInput): void {
  const base = slot * PRIM_STRIDE_WORDS
  const f32 = new Float32Array(out)
  const u32 = new Uint32Array(out)
  const { prim, materialIdx, flags } = input

  // Zero the record first so unused lanes are deterministic.
  for (let i = 0; i < PRIM_STRIDE_WORDS; i++) f32[base + i] = 0

  u32[base + 1] = materialIdx
  u32[base + 2] = flags
  u32[base + 3] = 0
  const d0 = base + 4
  const d1 = base + 8
  const d2 = base + 12

  switch (prim.kind) {
    case 'plane':
      u32[base] = KIND_PLANE
      f32[d0] = prim.normal.x
      f32[d0 + 1] = prim.normal.y
      f32[d0 + 2] = prim.normal.z
      f32[d0 + 3] = prim.d
      break
    case 'sphere':
      u32[base] = KIND_SPHERE
      f32[d0] = prim.center.x
      f32[d0 + 1] = prim.center.y
      f32[d0 + 2] = prim.center.z
      f32[d0 + 3] = prim.radius
      break
    case 'box':
      u32[base] = KIND_BOX
      f32[d0] = prim.min.x
      f32[d0 + 1] = prim.min.y
      f32[d0 + 2] = prim.min.z
      f32[d1] = prim.max.x
      f32[d1 + 1] = prim.max.y
      f32[d1 + 2] = prim.max.z
      break
    case 'quad':
      u32[base] = KIND_QUAD
      f32[d0] = prim.center.x
      f32[d0 + 1] = prim.center.y
      f32[d0 + 2] = prim.center.z
      f32[d1] = prim.rotation.x
      f32[d1 + 1] = prim.rotation.y
      f32[d1 + 2] = prim.rotation.z
      f32[d1 + 3] = prim.rotation.w
      f32[d2] = prim.halfX
      f32[d2 + 1] = prim.halfY
      break
    case 'disc':
      u32[base] = KIND_DISC
      f32[d0] = prim.center.x
      f32[d0 + 1] = prim.center.y
      f32[d0 + 2] = prim.center.z
      f32[d0 + 3] = prim.radius
      f32[d1] = prim.rotation.x
      f32[d1 + 1] = prim.rotation.y
      f32[d1 + 2] = prim.rotation.z
      f32[d1 + 3] = prim.rotation.w
      break
    case 'capsule':
      u32[base] = KIND_CAPSULE
      f32[d0] = prim.a.x
      f32[d0 + 1] = prim.a.y
      f32[d0 + 2] = prim.a.z
      f32[d0 + 3] = prim.radius
      f32[d1] = prim.b.x
      f32[d1 + 1] = prim.b.y
      f32[d1 + 2] = prim.b.z
      break
  }
}

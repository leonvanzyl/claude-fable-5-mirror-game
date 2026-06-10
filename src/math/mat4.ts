/**
 * 4×4 matrices as flat 16-tuples in COLUMN-MAJOR order (matches WGSL
 * mat4x4<f32> memory layout): element (row r, col c) = m[c*4 + r].
 * All operations are fully unrolled with literal indices (tuple-safe under
 * noUncheckedIndexedAccess). Pure module — imports only ./vec3 and ./quat.
 */
import type { Quat } from './quat'
import type { Vec3 } from './vec3'
import { cross, dot, normalize, sub } from './vec3'

// prettier-ignore
export type Mat4 = [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
]

// prettier-ignore
export function mat4Identity(): Mat4 {
  return [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]
}

/** out = a · b (b applied first when transforming column vectors). */
export function mat4Multiply(a: Mat4, b: Mat4): Mat4 {
  const [a00, a10, a20, a30, a01, a11, a21, a31, a02, a12, a22, a32, a03, a13, a23, a33] = a
  const [b00, b10, b20, b30, b01, b11, b21, b31, b02, b12, b22, b32, b03, b13, b23, b33] = b
  return [
    a00 * b00 + a01 * b10 + a02 * b20 + a03 * b30,
    a10 * b00 + a11 * b10 + a12 * b20 + a13 * b30,
    a20 * b00 + a21 * b10 + a22 * b20 + a23 * b30,
    a30 * b00 + a31 * b10 + a32 * b20 + a33 * b30,
    a00 * b01 + a01 * b11 + a02 * b21 + a03 * b31,
    a10 * b01 + a11 * b11 + a12 * b21 + a13 * b31,
    a20 * b01 + a21 * b11 + a22 * b21 + a23 * b31,
    a30 * b01 + a31 * b11 + a32 * b21 + a33 * b31,
    a00 * b02 + a01 * b12 + a02 * b22 + a03 * b32,
    a10 * b02 + a11 * b12 + a12 * b22 + a13 * b32,
    a20 * b02 + a21 * b12 + a22 * b22 + a23 * b32,
    a30 * b02 + a31 * b12 + a32 * b22 + a33 * b32,
    a00 * b03 + a01 * b13 + a02 * b23 + a03 * b33,
    a10 * b03 + a11 * b13 + a12 * b23 + a13 * b33,
    a20 * b03 + a21 * b13 + a22 * b23 + a23 * b33,
    a30 * b03 + a31 * b13 + a32 * b23 + a33 * b33,
  ]
}

export function mat4Transpose(m: Mat4): Mat4 {
  const [m00, m10, m20, m30, m01, m11, m21, m31, m02, m12, m22, m32, m03, m13, m23, m33] = m
  return [m00, m01, m02, m03, m10, m11, m12, m13, m20, m21, m22, m23, m30, m31, m32, m33]
}

/** General 4×4 inverse via cofactors; returns null when singular. */
export function mat4Invert(m: Mat4): Mat4 | null {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m

  const b00 = a00 * a11 - a01 * a10
  const b01 = a00 * a12 - a02 * a10
  const b02 = a00 * a13 - a03 * a10
  const b03 = a01 * a12 - a02 * a11
  const b04 = a01 * a13 - a03 * a11
  const b05 = a02 * a13 - a03 * a12
  const b06 = a20 * a31 - a21 * a30
  const b07 = a20 * a32 - a22 * a30
  const b08 = a20 * a33 - a23 * a30
  const b09 = a21 * a32 - a22 * a31
  const b10 = a21 * a33 - a23 * a31
  const b11 = a22 * a33 - a23 * a32

  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06
  if (det === 0) return null
  const invDet = 1 / det

  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * invDet,
    (a02 * b10 - a01 * b11 - a03 * b09) * invDet,
    (a31 * b05 - a32 * b04 + a33 * b03) * invDet,
    (a22 * b04 - a21 * b05 - a23 * b03) * invDet,
    (a12 * b08 - a10 * b11 - a13 * b07) * invDet,
    (a00 * b11 - a02 * b08 + a03 * b07) * invDet,
    (a32 * b02 - a30 * b05 - a33 * b01) * invDet,
    (a20 * b05 - a22 * b02 + a23 * b01) * invDet,
    (a10 * b10 - a11 * b08 + a13 * b06) * invDet,
    (a01 * b08 - a00 * b10 - a03 * b06) * invDet,
    (a30 * b04 - a31 * b02 + a33 * b00) * invDet,
    (a21 * b02 - a20 * b04 - a23 * b00) * invDet,
    (a11 * b07 - a10 * b09 - a12 * b06) * invDet,
    (a00 * b09 - a01 * b07 + a02 * b06) * invDet,
    (a31 * b01 - a30 * b03 - a32 * b00) * invDet,
    (a20 * b03 - a21 * b01 + a22 * b00) * invDet,
  ]
}

/**
 * Right-handed perspective projection with WebGPU clip-space depth z ∈ [0, 1]
 * (camera looks down −Z in view space). fovY in radians.
 */
export function mat4Perspective(fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2)
  const rangeInv = 1 / (near - far)
  // prettier-ignore
  return [
    f / aspect, 0, 0,                      0,
    0,          f, 0,                      0,
    0,          0, far * rangeInv,        -1,
    0,          0, near * far * rangeInv,  0,
  ]
}

/**
 * View matrix from an orthonormal camera basis: right/up/forward unit vectors
 * (forward = direction the camera looks). View space looks down −Z.
 */
export function mat4ViewFromBasis(right: Vec3, up: Vec3, forward: Vec3, eye: Vec3): Mat4 {
  // prettier-ignore
  return [
    right.x,             up.x,             -forward.x,        0,
    right.y,             up.y,             -forward.y,        0,
    right.z,             up.z,             -forward.z,        0,
    -dot(right, eye),    -dot(up, eye),    dot(forward, eye), 1,
  ]
}

/** Right-handed lookAt view matrix. */
export function mat4LookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  const forward = normalize(sub(target, eye))
  const right = normalize(cross(forward, up))
  const trueUp = cross(right, forward)
  return mat4ViewFromBasis(right, trueUp, forward, eye)
}

export function mat4FromQuat(q: Quat): Mat4 {
  const { x, y, z, w } = q
  const x2 = x + x
  const y2 = y + y
  const z2 = z + z
  const xx = x * x2
  const xy = x * y2
  const xz = x * z2
  const yy = y * y2
  const yz = y * z2
  const zz = z * z2
  const wx = w * x2
  const wy = w * y2
  const wz = w * z2
  // prettier-ignore
  return [
    1 - (yy + zz), xy + wz,       xz - wy,       0,
    xy - wz,       1 - (xx + zz), yz + wx,       0,
    xz + wy,       yz - wx,       1 - (xx + yy), 0,
    0,             0,             0,             1,
  ]
}

export function mat4Translation(t: Vec3): Mat4 {
  // prettier-ignore
  return [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    t.x, t.y, t.z, 1,
  ]
}

export function mat4Scaling(s: Vec3): Mat4 {
  // prettier-ignore
  return [
    s.x, 0, 0, 0,
    0, s.y, 0, 0,
    0, 0, s.z, 0,
    0, 0, 0, 1,
  ]
}

/** Model matrix from TRS: translation · rotation · scale. */
export function mat4Compose(translation: Vec3, rotation: Quat, scaling: Vec3): Mat4 {
  return mat4Multiply(mat4Translation(translation), mat4Multiply(mat4FromQuat(rotation), mat4Scaling(scaling)))
}

/** Transform a point by an AFFINE matrix (w = 1, no perspective divide). */
export function mat4TransformPoint(m: Mat4, p: Vec3): Vec3 {
  return {
    x: m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12],
    y: m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13],
    z: m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14],
  }
}

/** Transform a direction (w = 0: rotation/scale only, translation ignored). */
export function mat4TransformDir(m: Mat4, v: Vec3): Vec3 {
  return {
    x: m[0] * v.x + m[4] * v.y + m[8] * v.z,
    y: m[1] * v.x + m[5] * v.y + m[9] * v.z,
    z: m[2] * v.x + m[6] * v.y + m[10] * v.z,
  }
}

/** Transform a point with full perspective divide (clip → NDC, unprojection). */
export function mat4ProjectPoint(m: Mat4, p: Vec3): Vec3 {
  const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12]
  const y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13]
  const z = m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14]
  const w = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15]
  if (w === 0) return { x, y, z }
  return { x: x / w, y: y / w, z: z / w }
}

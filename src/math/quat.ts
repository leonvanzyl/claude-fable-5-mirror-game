/**
 * Quaternions as plain {x,y,z,w} objects (w = scalar part). All functions
 * assume unit quaternions unless stated. Pure module — imports only ./vec3.
 */
import type { Vec3 } from './vec3'
import { add, cross, dot, normalize, scale } from './vec3'

export interface Quat {
  x: number
  y: number
  z: number
  w: number
}

export function quat(x: number, y: number, z: number, w: number): Quat {
  return { x, y, z, w }
}

export function quatIdentity(): Quat {
  return { x: 0, y: 0, z: 0, w: 1 }
}

/** axis must be unit length. */
export function quatFromAxisAngle(axis: Vec3, angle: number): Quat {
  const half = angle / 2
  const s = Math.sin(half)
  return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(half) }
}

/** Hamilton product a·b: rotation b applied first, then a. */
export function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  }
}

/** Conjugate = inverse for unit quaternions. */
export function quatConjugate(q: Quat): Quat {
  return { x: -q.x, y: -q.y, z: -q.z, w: q.w }
}

export function quatNormalize(q: Quat): Quat {
  const len = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w)
  if (len === 0) return quatIdentity()
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len }
}

/** Rotate vector v by unit quaternion q: v' = v + w·t + qv×t, t = 2·(qv×v). */
export function quatRotate(q: Quat, v: Vec3): Vec3 {
  const qv: Vec3 = { x: q.x, y: q.y, z: q.z }
  const t = scale(cross(qv, v), 2)
  return add(add(v, scale(t, q.w)), cross(qv, t))
}

/** Rotate by the inverse of q (object-local transform of a world vector). */
export function quatRotateInv(q: Quat, v: Vec3): Vec3 {
  return quatRotate(quatConjugate(q), v)
}

/**
 * Shortest-arc rotation taking unit vector a onto unit vector b.
 * Handles the antiparallel case by rotating π around any axis ⟂ a.
 */
export function quatFromUnitVectors(a: Vec3, b: Vec3): Quat {
  const d = dot(a, b)
  if (d > 1 - 1e-12) return quatIdentity()
  if (d < -1 + 1e-12) {
    // a and b are opposite: pick a stable perpendicular axis.
    const axis =
      Math.abs(a.x) < 0.9 ? cross(a, { x: 1, y: 0, z: 0 }) : cross(a, { x: 0, y: 1, z: 0 })
    const u = normalize(axis)
    return { x: u.x, y: u.y, z: u.z, w: 0 }
  }
  const c = cross(a, b)
  return quatNormalize({ x: c.x, y: c.y, z: c.z, w: 1 + d })
}

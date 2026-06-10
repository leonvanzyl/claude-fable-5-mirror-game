import { describe, expect, it } from 'vitest'
import {
  quatConjugate,
  quatFromAxisAngle,
  quatFromUnitVectors,
  quatIdentity,
  quatMultiply,
  quatNormalize,
  quatRotate,
  quatRotateInv,
} from '../../src/math/quat'
import { mat4TransformDir, mat4FromQuat } from '../../src/math/mat4'
import { approxEqVec3, length, vec3 } from '../../src/math/vec3'
import { mulberry32, randUnitVec3 } from './helpers'

const EPS = 1e-12

describe('quat', () => {
  it('identity rotation is a no-op', () => {
    const v = vec3(1, 2, 3)
    expect(approxEqVec3(quatRotate(quatIdentity(), v), v, EPS)).toBe(true)
  })

  it('90° about Z maps +X to +Y', () => {
    const q = quatFromAxisAngle(vec3(0, 0, 1), Math.PI / 2)
    const r = quatRotate(q, vec3(1, 0, 0))
    expect(r.x).toBeCloseTo(0, 12)
    expect(r.y).toBeCloseTo(1, 12)
    expect(r.z).toBeCloseTo(0, 12)
  })

  it('rotate then rotateInv round-trips (seeded random)', () => {
    const rng = mulberry32(42)
    for (let i = 0; i < 30; i++) {
      const q = quatFromAxisAngle(randUnitVec3(rng), rng() * Math.PI * 2)
      const v = randUnitVec3(rng)
      const back = quatRotateInv(q, quatRotate(q, v))
      expect(approxEqVec3(back, v, 1e-9)).toBe(true)
    }
  })

  it('quatMultiply(a, b) applies b first, then a', () => {
    const rotX = quatFromAxisAngle(vec3(1, 0, 0), Math.PI / 2)
    const rotZ = quatFromAxisAngle(vec3(0, 0, 1), Math.PI / 2)
    const combined = quatMultiply(rotZ, rotX)
    // +Y --rotX 90°--> +Z --rotZ 90°--> +Z (Z is on the rotZ axis)
    const v1 = quatRotate(combined, vec3(0, 1, 0))
    expect(approxEqVec3(v1, vec3(0, 0, 1), 1e-12)).toBe(true)
    // +Z --rotX--> −Y --rotZ--> +X
    const v2 = quatRotate(combined, vec3(0, 0, 1))
    expect(approxEqVec3(v2, vec3(1, 0, 0), 1e-12)).toBe(true)
  })

  it('rotation preserves vector length', () => {
    const rng = mulberry32(99)
    for (let i = 0; i < 20; i++) {
      const q = quatFromAxisAngle(randUnitVec3(rng), rng() * Math.PI * 2)
      const v = vec3(rng() * 10 - 5, rng() * 10 - 5, rng() * 10 - 5)
      expect(length(quatRotate(q, v))).toBeCloseTo(length(v), 9)
    }
  })

  it('conjugate inverts the rotation', () => {
    const q = quatFromAxisAngle(vec3(0, 1, 0), 1.234)
    const v = vec3(3, -1, 2)
    const there = quatRotate(q, v)
    const back = quatRotate(quatConjugate(q), there)
    expect(approxEqVec3(back, v, 1e-9)).toBe(true)
  })

  it('mat4FromQuat agrees with quatRotate', () => {
    const rng = mulberry32(2024)
    for (let i = 0; i < 20; i++) {
      const q = quatFromAxisAngle(randUnitVec3(rng), rng() * Math.PI * 2)
      const v = randUnitVec3(rng)
      const viaQuat = quatRotate(q, v)
      const viaMat = mat4TransformDir(mat4FromQuat(q), v)
      expect(approxEqVec3(viaQuat, viaMat, 1e-9)).toBe(true)
    }
  })

  it('quatFromUnitVectors maps a onto b', () => {
    const rng = mulberry32(777)
    for (let i = 0; i < 30; i++) {
      const a = randUnitVec3(rng)
      const b = randUnitVec3(rng)
      const q = quatFromUnitVectors(a, b)
      expect(approxEqVec3(quatRotate(q, a), b, 1e-9)).toBe(true)
    }
  })

  it('quatFromUnitVectors handles the antiparallel case', () => {
    const a = vec3(0, 0, 1)
    const q = quatFromUnitVectors(a, vec3(0, 0, -1))
    expect(approxEqVec3(quatRotate(q, a), vec3(0, 0, -1), 1e-9)).toBe(true)
    // And a non-axis antiparallel pair.
    const u = vec3(Math.SQRT1_2, Math.SQRT1_2, 0)
    const q2 = quatFromUnitVectors(u, vec3(-Math.SQRT1_2, -Math.SQRT1_2, 0))
    expect(approxEqVec3(quatRotate(q2, u), vec3(-Math.SQRT1_2, -Math.SQRT1_2, 0), 1e-9)).toBe(true)
  })

  it('quatNormalize produces a unit quaternion', () => {
    const q = quatNormalize({ x: 1, y: 2, z: 3, w: 4 })
    const len = Math.sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w)
    expect(len).toBeCloseTo(1, 12)
  })
})

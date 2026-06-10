import { describe, expect, it } from 'vitest'
import {
  mat4Compose,
  mat4Identity,
  mat4Invert,
  mat4LookAt,
  mat4Multiply,
  mat4Perspective,
  mat4ProjectPoint,
  mat4Scaling,
  mat4TransformDir,
  mat4TransformPoint,
  mat4Translation,
  mat4Transpose,
  mat4ViewFromBasis,
  type Mat4,
} from '../../src/math/mat4'
import { quatFromAxisAngle } from '../../src/math/quat'
import { approxEqVec3, vec3 } from '../../src/math/vec3'
import { mulberry32, randUnitVec3, randVec3 } from './helpers'

function expectMat4Close(a: Mat4, b: Mat4, digits = 9): void {
  for (let i = 0; i < 16; i++) {
    expect(a[i]).toBeCloseTo(b[i] as number, digits)
  }
}

describe('mat4', () => {
  it('multiply by identity is a no-op', () => {
    const m = mat4Compose(vec3(1, 2, 3), quatFromAxisAngle(vec3(0, 1, 0), 0.7), vec3(2, 2, 2))
    expectMat4Close(mat4Multiply(m, mat4Identity()), m)
    expectMat4Close(mat4Multiply(mat4Identity(), m), m)
  })

  it('inverse(M) · M ≈ I for random TRS matrices (seeded)', () => {
    const rng = mulberry32(31337)
    for (let i = 0; i < 25; i++) {
      const m = mat4Compose(
        randVec3(rng, -10, 10),
        quatFromAxisAngle(randUnitVec3(rng), rng() * Math.PI * 2),
        vec3(0.5 + rng() * 3, 0.5 + rng() * 3, 0.5 + rng() * 3),
      )
      const inv = mat4Invert(m)
      expect(inv).not.toBeNull()
      expectMat4Close(mat4Multiply(inv as Mat4, m), mat4Identity(), 8)
    }
  })

  it('inverse of a singular matrix returns null', () => {
    const zeroScale = mat4Scaling(vec3(0, 1, 1))
    expect(mat4Invert(zeroScale)).toBeNull()
  })

  it('transpose is an involution and swaps (r,c)', () => {
    const m = mat4Translation(vec3(1, 2, 3))
    const t = mat4Transpose(m)
    // Translation column becomes a row.
    expect(t[3]).toBe(1)
    expect(t[7]).toBe(2)
    expect(t[11]).toBe(3)
    expectMat4Close(mat4Transpose(t), m)
  })

  it('perspective maps z = −near → NDC 0 and z = −far → NDC 1 (WebGPU [0,1])', () => {
    const p = mat4Perspective(Math.PI / 3, 16 / 9, 0.1, 100)
    const onNear = mat4ProjectPoint(p, vec3(0, 0, -0.1))
    const onFar = mat4ProjectPoint(p, vec3(0, 0, -100))
    expect(onNear.z).toBeCloseTo(0, 9)
    expect(onFar.z).toBeCloseTo(1, 9)
    expect(onNear.x).toBeCloseTo(0, 12)
    expect(onNear.y).toBeCloseTo(0, 12)
  })

  it('perspective vertical FOV edge hits NDC y = ±1', () => {
    const fovY = Math.PI / 2
    const p = mat4Perspective(fovY, 1, 0.1, 100)
    // At distance 1 the frustum half-height is tan(fov/2) = 1.
    const top = mat4ProjectPoint(p, vec3(0, 1, -1))
    expect(top.y).toBeCloseTo(1, 9)
  })

  it('lookAt: world target maps to view-space −Z axis', () => {
    const view = mat4LookAt(vec3(0, 0, 5), vec3(0, 0, 0), vec3(0, 1, 0))
    const origin = mat4TransformPoint(view, vec3(0, 0, 0))
    expect(approxEqVec3(origin, vec3(0, 0, -5), 1e-9)).toBe(true)
    // A point to the camera's right (+X world here) stays +X in view space.
    const right = mat4TransformPoint(view, vec3(1, 0, 5))
    expect(approxEqVec3(right, vec3(1, 0, 0), 1e-9)).toBe(true)
    // Eye maps to view-space origin.
    const eye = mat4TransformPoint(view, vec3(0, 0, 5))
    expect(approxEqVec3(eye, vec3(0, 0, 0), 1e-9)).toBe(true)
  })

  it('mat4ViewFromBasis matches lookAt built from the same basis', () => {
    const eye = vec3(3, 2, 8)
    const view = mat4LookAt(eye, vec3(0, 0, 0), vec3(0, 1, 0))
    // Extract the orthonormal basis lookAt produced (rows of the rotation
    // block) and rebuild the view matrix from it — must be identical.
    const right = vec3(view[0], view[4], view[8])
    const up = vec3(view[1], view[5], view[9])
    const forward = vec3(-view[2], -view[6], -view[10])
    const viaBasis = mat4ViewFromBasis(right, up, forward, eye)
    expectMat4Close(viaBasis, view, 9)
  })

  it('transformDir ignores translation; transformPoint applies it', () => {
    const m = mat4Translation(vec3(10, 20, 30))
    expect(approxEqVec3(mat4TransformDir(m, vec3(1, 2, 3)), vec3(1, 2, 3))).toBe(true)
    expect(approxEqVec3(mat4TransformPoint(m, vec3(1, 2, 3)), vec3(11, 22, 33))).toBe(true)
  })

  it('compose applies scale, then rotation, then translation', () => {
    const rot90z = quatFromAxisAngle(vec3(0, 0, 1), Math.PI / 2)
    const m = mat4Compose(vec3(100, 0, 0), rot90z, vec3(2, 2, 2))
    // (1,0,0) → scale → (2,0,0) → rotZ90 → (0,2,0) → translate → (100,2,0)
    const p = mat4TransformPoint(m, vec3(1, 0, 0))
    expect(p.x).toBeCloseTo(100, 9)
    expect(p.y).toBeCloseTo(2, 9)
    expect(p.z).toBeCloseTo(0, 9)
  })

  it('inverse view-projection round-trips a point (the picking path)', () => {
    const view = mat4LookAt(vec3(0, 2, 6), vec3(0, 0, 0), vec3(0, 1, 0))
    const proj = mat4Perspective(Math.PI / 4, 16 / 9, 0.1, 100)
    const viewProj = mat4Multiply(proj, view)
    const invVP = mat4Invert(viewProj)
    expect(invVP).not.toBeNull()
    const world = vec3(0.5, 0.25, -1)
    const ndc = mat4ProjectPoint(viewProj, world)
    const back = mat4ProjectPoint(invVP as Mat4, ndc)
    expect(approxEqVec3(back, world, 1e-6)).toBe(true)
  })
})

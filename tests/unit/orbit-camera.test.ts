import { describe, expect, it } from 'vitest'
import { degToRad } from '../../src/math/scalar'
import { cross, dot, length, sub, vec3 } from '../../src/math/vec3'
import { mat4Multiply, mat4Transpose, mat4ViewFromBasis } from '../../src/math/mat4'
import { OrbitCamera, orbitFromLookAt } from '../../src/scene/OrbitCamera'

describe('OrbitCamera', () => {
  it('position from spherical coordinates (hand-derived)', () => {
    const cam = new OrbitCamera(0, 0, 5)
    expect(cam.position().x).toBeCloseTo(0, 12)
    expect(cam.position().y).toBeCloseTo(0, 12)
    expect(cam.position().z).toBeCloseTo(5, 12)

    const fromX = new OrbitCamera(Math.PI / 2, 0, 5)
    expect(fromX.position().x).toBeCloseTo(5, 12)
    expect(fromX.position().z).toBeCloseTo(0, 12)

    const elevated = new OrbitCamera(0, Math.PI / 4, 5)
    expect(elevated.position().y).toBeCloseTo(5 * Math.SQRT1_2, 12)
    expect(elevated.position().z).toBeCloseTo(5 * Math.SQRT1_2, 12)
  })

  it('position respects a non-origin target', () => {
    const cam = new OrbitCamera(0, 0, 3, vec3(1, 2, 3))
    expect(cam.position().x).toBeCloseTo(1, 12)
    expect(cam.position().y).toBeCloseTo(2, 12)
    expect(cam.position().z).toBeCloseTo(6, 12)
  })

  it('orbitFromLookAt round-trips the pose', () => {
    const pos = vec3(4.5, 4.0, 8.0)
    const target = vec3(0, 1, 0)
    const cam = orbitFromLookAt(pos, target, Math.PI / 3)
    const p = cam.position()
    expect(p.x).toBeCloseTo(pos.x, 9)
    expect(p.y).toBeCloseTo(pos.y, 9)
    expect(p.z).toBeCloseTo(pos.z, 9)
  })

  it('elevation clamps at ±85° (no pole flip)', () => {
    const cam = new OrbitCamera(0, 0, 5)
    cam.orbit(0, Math.PI) // way past the pole
    expect(cam.elevation).toBeCloseTo(degToRad(85), 9)
    cam.orbit(0, -Math.PI * 2)
    expect(cam.elevation).toBeCloseTo(-degToRad(85), 9)
  })

  it('zoom clamps to min/max distance', () => {
    const cam = new OrbitCamera(0, 0, 5)
    cam.zoom(1e6)
    expect(cam.distance).toBe(cam.limits.maxDistance)
    cam.zoom(1e-9)
    expect(cam.distance).toBe(cam.limits.minDistance)
  })

  it('version bumps on real changes only (the F07 dirty counter)', () => {
    const cam = new OrbitCamera(0, 0, 5)
    const v0 = cam.version
    cam.orbit(0.1, 0)
    expect(cam.version).toBe(v0 + 1)
    cam.orbit(0, 0) // no-op
    expect(cam.version).toBe(v0 + 1)
    cam.zoom(1) // no-op
    expect(cam.version).toBe(v0 + 1)
    cam.zoom(1e6)
    expect(cam.version).toBe(v0 + 2)
    cam.zoom(1e6) // already at max — clamped no-op
    expect(cam.version).toBe(v0 + 2)
  })

  it('basis is orthonormal and forward points at the target', () => {
    const cam = new OrbitCamera(0.7, 0.4, 6, vec3(0, 1, 0))
    const b = cam.basis(16 / 9)
    expect(length(b.right)).toBeCloseTo(1, 9)
    expect(length(b.up)).toBeCloseTo(1, 9)
    expect(length(b.forward)).toBeCloseTo(1, 9)
    expect(dot(b.right, b.up)).toBeCloseTo(0, 9)
    expect(dot(b.right, b.forward)).toBeCloseTo(0, 9)
    expect(dot(b.up, b.forward)).toBeCloseTo(0, 9)
    // View-space handedness: right × up = −forward (camera looks down −Z).
    const rxu = cross(b.right, b.up)
    expect(rxu.x).toBeCloseTo(-b.forward.x, 9)
    expect(rxu.y).toBeCloseTo(-b.forward.y, 9)
    expect(rxu.z).toBeCloseTo(-b.forward.z, 9)
    // forward aims at the target
    const toTarget = sub(cam.target, cam.position())
    const d = length(toTarget)
    expect(dot(toTarget, b.forward)).toBeCloseTo(d, 9)
  })

  it('view matrix rotation block is orthonormal (Rᵀ·R = I)', () => {
    const cam = new OrbitCamera(1.2, -0.5, 8, vec3(1, 0, -1))
    const b = cam.basis(1)
    const view = mat4ViewFromBasis(b.right, b.up, b.forward, cam.position())
    // Zero the translation row to isolate the rotation block.
    const r = [...view] as typeof view
    r[12] = 0
    r[13] = 0
    r[14] = 0
    const rtr = mat4Multiply(mat4Transpose(r), r)
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    for (let i = 0; i < 16; i++) {
      expect(rtr[i]).toBeCloseTo(identity[i]!, 9)
    }
  })
})

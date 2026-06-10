import { describe, expect, it } from 'vitest'
import { reflect } from '../../src/core/reflect'
import { dot, length, negate, normalize, vec3 } from '../../src/math/vec3'
import { mulberry32, randUnitVec3 } from './helpers'

describe('reflect', () => {
  it('45° incidence on a horizontal mirror: (1,−1,0)/√2 → (1,1,0)/√2', () => {
    const d = normalize(vec3(1, -1, 0))
    const r = reflect(d, vec3(0, 1, 0))
    expect(r.x).toBeCloseTo(Math.SQRT1_2, 12)
    expect(r.y).toBeCloseTo(Math.SQRT1_2, 12)
    expect(r.z).toBeCloseTo(0, 12)
  })

  it('normal incidence bounces straight back', () => {
    const r = reflect(vec3(0, -1, 0), vec3(0, 1, 0))
    expect(r.x).toBeCloseTo(0, 12)
    expect(r.y).toBeCloseTo(1, 12)
  })

  it('|R| = 1 for unit inputs (seeded random)', () => {
    const rng = mulberry32(555)
    for (let i = 0; i < 50; i++) {
      const d = randUnitVec3(rng)
      const n = randUnitVec3(rng)
      expect(length(reflect(d, n))).toBeCloseTo(1, 9)
    }
  })

  it('dot(R, N) = −dot(D, N) (seeded random)', () => {
    const rng = mulberry32(556)
    for (let i = 0; i < 50; i++) {
      const d = randUnitVec3(rng)
      const n = randUnitVec3(rng)
      const r = reflect(d, n)
      expect(dot(r, n)).toBeCloseTo(-dot(d, n), 9)
    }
  })

  it('angle of incidence equals angle of reflection (seeded random)', () => {
    const rng = mulberry32(557)
    for (let i = 0; i < 50; i++) {
      const n = randUnitVec3(rng)
      let d = randUnitVec3(rng)
      // Make d an incoming direction (towards the surface).
      if (dot(d, n) > 0) d = negate(d)
      const r = reflect(d, n)
      const angleIn = Math.acos(Math.min(1, Math.abs(dot(d, n))))
      const angleOut = Math.acos(Math.min(1, Math.abs(dot(r, n))))
      expect(angleOut).toBeCloseTo(angleIn, 9)
    }
  })

  it('is invariant under normal sign flip', () => {
    const d = normalize(vec3(0.3, -0.8, 0.5))
    const n = normalize(vec3(0.1, 0.9, -0.2))
    const r1 = reflect(d, n)
    const r2 = reflect(d, negate(n))
    expect(r1.x).toBeCloseTo(r2.x, 12)
    expect(r1.y).toBeCloseTo(r2.y, 12)
    expect(r1.z).toBeCloseTo(r2.z, 12)
  })

  it('tangential component is preserved', () => {
    const d = normalize(vec3(3, -4, 0))
    const r = reflect(d, vec3(0, 1, 0))
    expect(r.x).toBeCloseTo(d.x, 12)
    expect(r.z).toBeCloseTo(d.z, 12)
    expect(r.y).toBeCloseTo(-d.y, 12)
  })

  it('double reflection off parallel mirrors restores the direction', () => {
    const d = normalize(vec3(0.5, -1, 0.25))
    const n = vec3(0, 1, 0)
    const twice = reflect(reflect(d, n), n)
    expect(twice.x).toBeCloseTo(d.x, 12)
    expect(twice.y).toBeCloseTo(d.y, 12)
    expect(twice.z).toBeCloseTo(d.z, 12)
  })
})

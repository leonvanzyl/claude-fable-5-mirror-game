import { describe, expect, it } from 'vitest'
import { intersectSphere, type SpherePrim } from '../../src/core/intersect'
import { makeRay } from '../../src/core/ray'
import { distance, dot, length, vec3 } from '../../src/math/vec3'
import { mulberry32, randUnitVec3, randVec3 } from './helpers'

const unit: SpherePrim = { kind: 'sphere', center: vec3(0, 0, 0), radius: 1 }
const TMIN = 1e-4
const TMAX = 1000

describe('intersectSphere', () => {
  it('head-on hit: entry point and outward normal', () => {
    const hit = intersectSphere(makeRay(vec3(0, 0, 5), vec3(0, 0, -1)), unit, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(4, 12)
    expect(hit!.point.z).toBeCloseTo(1, 12)
    expect(hit!.normal.z).toBeCloseTo(1, 12)
  })

  it('miss: parallel ray offset beyond the radius', () => {
    expect(intersectSphere(makeRay(vec3(2, 0, 5), vec3(0, 0, -1)), unit, TMIN, TMAX)).toBeNull()
  })

  it('grazing tangent: single root, normal perpendicular to ray', () => {
    const hit = intersectSphere(makeRay(vec3(1, 0, 5), vec3(0, 0, -1)), unit, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(5, 6)
    expect(hit!.point.x).toBeCloseTo(1, 6)
    expect(Math.abs(dot(hit!.normal, vec3(0, 0, -1)))).toBeLessThan(1e-6)
  })

  it('inside: ray from the center exits with inward-flipped normal', () => {
    const hit = intersectSphere(makeRay(vec3(0, 0, 0), vec3(1, 0, 0)), unit, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(1, 12)
    expect(hit!.normal.x).toBeCloseTo(-1, 12) // flipped so dot(N, dir) < 0
  })

  it('behind origin: sphere entirely behind the ray gives null', () => {
    expect(intersectSphere(makeRay(vec3(0, 0, 5), vec3(0, 0, 1)), unit, TMIN, TMAX)).toBeNull()
  })

  it('origin exactly on the surface heading inward: returns the far exit', () => {
    const hit = intersectSphere(makeRay(vec3(0, 0, 1), vec3(0, 0, -1)), unit, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(2, 12)
  })

  it('respects tMax', () => {
    expect(intersectSphere(makeRay(vec3(0, 0, 5), vec3(0, 0, -1)), unit, TMIN, 3)).toBeNull()
  })

  it('numerically stable for distant origins (b ≈ √disc regime)', () => {
    // Origin 10⁶ away: naive quadratic loses the near root to cancellation.
    const far = makeRay(vec3(0, 0, 1e6), vec3(0, 0, -1))
    const hit = intersectSphere(far, unit, TMIN, 1e7)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(1e6 - 1, 3)
    expect(hit!.point.z).toBeCloseTo(1, 6)
  })

  it('property: hit points lie on the sphere surface, normals unit & opposing', () => {
    const rng = mulberry32(202)
    const prim: SpherePrim = { kind: 'sphere', center: vec3(1, -2, 3), radius: 1.7 }
    for (let i = 0; i < 100; i++) {
      const ray = makeRay(randVec3(rng, -10, 10), randUnitVec3(rng))
      const hit = intersectSphere(ray, prim, TMIN, TMAX)
      if (hit) {
        expect(Math.abs(distance(hit.point, prim.center) - prim.radius)).toBeLessThan(1e-7)
        expect(length(hit.normal)).toBeCloseTo(1, 7)
        expect(dot(hit.normal, ray.dir)).toBeLessThanOrEqual(0)
      }
    }
  })
})

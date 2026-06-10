import { describe, expect, it } from 'vitest'
import { intersectPlane, type PlanePrim } from '../../src/core/intersect'
import { makeRay } from '../../src/core/ray'
import { dot, sub, vec3 } from '../../src/math/vec3'
import { mulberry32, randUnitVec3, randVec3 } from './helpers'

const floor: PlanePrim = { kind: 'plane', normal: vec3(0, 1, 0), d: 0 }
const TMIN = 1e-4
const TMAX = 1000

describe('intersectPlane', () => {
  it('hit: vertical ray onto y=0 from above', () => {
    const hit = intersectPlane(makeRay(vec3(0, 2, 0), vec3(0, -1, 0)), floor, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(2, 12)
    expect(hit!.point.y).toBeCloseTo(0, 12)
    expect(hit!.normal).toEqual(vec3(0, 1, 0))
  })

  it('behind origin: plane behind the ray gives null', () => {
    expect(intersectPlane(makeRay(vec3(0, 2, 0), vec3(0, 1, 0)), floor, TMIN, TMAX)).toBeNull()
  })

  it('parallel ray misses (zero denominator, no NaN)', () => {
    expect(intersectPlane(makeRay(vec3(0, 2, 0), vec3(1, 0, 0)), floor, TMIN, TMAX)).toBeNull()
  })

  it('normal flips toward the ray when hit from below', () => {
    const hit = intersectPlane(makeRay(vec3(0, -2, 0), vec3(0, 1, 0)), floor, TMIN, TMAX)
    expect(hit).not.toBeNull()
    // toBeCloseTo sidesteps the −0 vs +0 strictness of toEqual.
    expect(hit!.normal.x).toBeCloseTo(0, 12)
    expect(hit!.normal.y).toBeCloseTo(-1, 12)
    expect(hit!.normal.z).toBeCloseTo(0, 12)
    expect(dot(hit!.normal, vec3(0, 1, 0))).toBeLessThan(0)
  })

  it('offset plane (y = 3) hits at the right height', () => {
    const elevated: PlanePrim = { kind: 'plane', normal: vec3(0, 1, 0), d: 3 }
    const hit = intersectPlane(makeRay(vec3(0, 10, 0), vec3(0, -1, 0)), elevated, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(7, 12)
    expect(hit!.point.y).toBeCloseTo(3, 12)
  })

  it('tilted plane with diagonal ray (hand-derived)', () => {
    // Plane x + y = 2 (normal (1,1,0)/√2, d = √2), ray from origin along +X.
    const tilted: PlanePrim = {
      kind: 'plane',
      normal: vec3(Math.SQRT1_2, Math.SQRT1_2, 0),
      d: Math.SQRT2,
    }
    const hit = intersectPlane(makeRay(vec3(0, 0, 0), vec3(1, 0, 0)), tilted, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(2, 12)
    expect(hit!.point.x).toBeCloseTo(2, 12)
  })

  it('respects tMin (hit exactly at origin is filtered)', () => {
    const ray = makeRay(vec3(0, 0, 0), vec3(0, -1, 0))
    expect(intersectPlane(ray, floor, TMIN, TMAX)).toBeNull()
  })

  it('respects tMax', () => {
    const ray = makeRay(vec3(0, 50, 0), vec3(0, -1, 0))
    expect(intersectPlane(ray, floor, TMIN, 10)).toBeNull()
  })

  it('property: hit points satisfy dot(N, P) = d and dot(N, dir) < 0', () => {
    const rng = mulberry32(101)
    for (let i = 0; i < 100; i++) {
      const origin = randVec3(rng, -10, 10)
      const dir = randUnitVec3(rng)
      const ray = makeRay(origin, dir)
      const hit = intersectPlane(ray, floor, TMIN, TMAX)
      if (hit) {
        expect(Math.abs(dot(floor.normal, hit.point) - floor.d)).toBeLessThan(1e-7)
        expect(dot(hit.normal, ray.dir)).toBeLessThan(0)
        // Point lies on the ray at distance t.
        const back = sub(hit.point, origin)
        expect(Math.abs(dot(back, back) - hit.t * hit.t)).toBeLessThan(1e-6 * (1 + hit.t * hit.t))
      }
    }
  })
})

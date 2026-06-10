import { describe, expect, it } from 'vitest'
import { intersectDisc, type DiscPrim } from '../../src/core/intersect'
import { makeRay } from '../../src/core/ray'
import { quatFromUnitVectors, quatIdentity, quatRotateInv } from '../../src/math/quat'
import { dot, length, sub, vec3 } from '../../src/math/vec3'
import { mulberry32, randUnitVec3, randVec3 } from './helpers'

const disc: DiscPrim = {
  kind: 'disc',
  center: vec3(0, 0, 0),
  rotation: quatIdentity(),
  radius: 1,
}
const TMIN = 1e-4
const TMAX = 1000

describe('intersectDisc', () => {
  it('head-on hit at the center', () => {
    const hit = intersectDisc(makeRay(vec3(0, 0, 5), vec3(0, 0, -1)), disc, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(5, 12)
    expect(hit!.normal.z).toBeCloseTo(1, 12)
  })

  it('hits inside the radius, misses just outside', () => {
    expect(
      intersectDisc(makeRay(vec3(0.99, 0, 5), vec3(0, 0, -1)), disc, TMIN, TMAX),
    ).not.toBeNull()
    expect(intersectDisc(makeRay(vec3(1.01, 0, 5), vec3(0, 0, -1)), disc, TMIN, TMAX)).toBeNull()
    // Radius is radial, not per-axis: (0.8, 0.8) is at r ≈ 1.13 → miss.
    expect(intersectDisc(makeRay(vec3(0.8, 0.8, 5), vec3(0, 0, -1)), disc, TMIN, TMAX)).toBeNull()
  })

  it('parallel ray misses', () => {
    expect(intersectDisc(makeRay(vec3(0, 0, 5), vec3(0, 1, 0)), disc, TMIN, TMAX)).toBeNull()
  })

  it('behind origin gives null', () => {
    expect(intersectDisc(makeRay(vec3(0, 0, 5), vec3(0, 0, 1)), disc, TMIN, TMAX)).toBeNull()
  })

  it('disc facing −X (receiver orientation): hit from +X side', () => {
    const receiver: DiscPrim = {
      kind: 'disc',
      center: vec3(5, 2, 0),
      rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(-1, 0, 0)),
      radius: 0.5,
    }
    const hit = intersectDisc(makeRay(vec3(2, 2, 0), vec3(1, 0, 0)), receiver, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(3, 9)
    // Geometric normal −X faces the incoming +X ray after the flip rule.
    expect(hit!.normal.x).toBeCloseTo(-1, 9)
  })

  it('property: hit points lie on the disc within the radius', () => {
    const rng = mulberry32(505)
    const prim: DiscPrim = {
      kind: 'disc',
      center: vec3(-1, 1, 2),
      rotation: quatFromUnitVectors(vec3(0, 0, 1), randUnitVec3(rng)),
      radius: 1.4,
    }
    for (let i = 0; i < 150; i++) {
      const ray = makeRay(randVec3(rng, -8, 8), randUnitVec3(rng))
      const hit = intersectDisc(ray, prim, TMIN, TMAX)
      if (hit) {
        const local = quatRotateInv(prim.rotation, sub(hit.point, prim.center))
        expect(Math.abs(local.z)).toBeLessThan(1e-7)
        expect(local.x * local.x + local.y * local.y).toBeLessThanOrEqual(
          prim.radius * prim.radius + 1e-6,
        )
        expect(length(hit.normal)).toBeCloseTo(1, 7)
        expect(dot(hit.normal, ray.dir)).toBeLessThan(0)
      }
    }
  })
})

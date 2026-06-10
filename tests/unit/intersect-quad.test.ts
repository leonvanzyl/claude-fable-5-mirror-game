import { describe, expect, it } from 'vitest'
import { intersectQuad, type QuadPrim } from '../../src/core/intersect'
import { makeRay } from '../../src/core/ray'
import { quatFromAxisAngle, quatIdentity, quatRotateInv } from '../../src/math/quat'
import { dot, length, sub, vec3 } from '../../src/math/vec3'
import { mulberry32, randUnitVec3, randVec3 } from './helpers'

// 2×1 quad at the origin facing +Z.
const quad: QuadPrim = {
  kind: 'quad',
  center: vec3(0, 0, 0),
  rotation: quatIdentity(),
  halfX: 1,
  halfY: 0.5,
}
const TMIN = 1e-4
const TMAX = 1000

describe('intersectQuad', () => {
  it('head-on hit at the center', () => {
    const hit = intersectQuad(makeRay(vec3(0, 0, 5), vec3(0, 0, -1)), quad, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(5, 12)
    expect(hit!.normal.z).toBeCloseTo(1, 12)
  })

  it('hits inside the extents, misses just outside', () => {
    expect(
      intersectQuad(makeRay(vec3(0.9, 0.4, 5), vec3(0, 0, -1)), quad, TMIN, TMAX),
    ).not.toBeNull()
    expect(intersectQuad(makeRay(vec3(1.1, 0, 5), vec3(0, 0, -1)), quad, TMIN, TMAX)).toBeNull()
    expect(intersectQuad(makeRay(vec3(0, 0.6, 5), vec3(0, 0, -1)), quad, TMIN, TMAX)).toBeNull()
  })

  it('the asymmetric extents are respected per-axis', () => {
    // x = 0.9 is inside halfX=1 but the same value on y exceeds halfY=0.5.
    expect(
      intersectQuad(makeRay(vec3(0.9, 0, 5), vec3(0, 0, -1)), quad, TMIN, TMAX),
    ).not.toBeNull()
    expect(intersectQuad(makeRay(vec3(0, 0.9, 5), vec3(0, 0, -1)), quad, TMIN, TMAX)).toBeNull()
  })

  it('parallel ray misses', () => {
    expect(intersectQuad(makeRay(vec3(0, 0, 5), vec3(1, 0, 0)), quad, TMIN, TMAX)).toBeNull()
  })

  it('behind origin gives null', () => {
    expect(intersectQuad(makeRay(vec3(0, 0, 5), vec3(0, 0, 1)), quad, TMIN, TMAX)).toBeNull()
  })

  it('hit from the back face flips the normal toward the ray', () => {
    const hit = intersectQuad(makeRay(vec3(0, 0, -5), vec3(0, 0, 1)), quad, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.normal.z).toBeCloseTo(-1, 12)
    expect(dot(hit!.normal, vec3(0, 0, 1))).toBeLessThan(0)
  })

  it('quad rotated 45° about Y: head-on ray still hits the center', () => {
    const rotated: QuadPrim = {
      ...quad,
      rotation: quatFromAxisAngle(vec3(0, 1, 0), Math.PI / 4),
    }
    const hit = intersectQuad(makeRay(vec3(0, 0, 5), vec3(0, 0, -1)), rotated, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(5, 12)
    // World normal is +Z rotated 45° about Y = (√2/2, 0, √2/2).
    expect(hit!.normal.x).toBeCloseTo(Math.SQRT1_2, 9)
    expect(hit!.normal.z).toBeCloseTo(Math.SQRT1_2, 9)
  })

  it('rotated quad rejects a ray beyond its projected extent', () => {
    // 45° about Y shrinks the world-x footprint to halfX·cos45 ≈ 0.707.
    const rotated: QuadPrim = {
      ...quad,
      rotation: quatFromAxisAngle(vec3(0, 1, 0), Math.PI / 4),
    }
    expect(
      intersectQuad(makeRay(vec3(0.9, 0, 5), vec3(0, 0, -1)), rotated, TMIN, TMAX),
    ).toBeNull()
  })

  it('property: hit points lie on the quad plane within extents', () => {
    const rng = mulberry32(404)
    const prim: QuadPrim = {
      kind: 'quad',
      center: vec3(1, 2, -1),
      rotation: quatFromAxisAngle(randUnitVec3(rng), rng() * Math.PI * 2),
      halfX: 1.2,
      halfY: 0.8,
    }
    for (let i = 0; i < 150; i++) {
      const ray = makeRay(randVec3(rng, -8, 8), randUnitVec3(rng))
      const hit = intersectQuad(ray, prim, TMIN, TMAX)
      if (hit) {
        const local = quatRotateInv(prim.rotation, sub(hit.point, prim.center))
        expect(Math.abs(local.z)).toBeLessThan(1e-7)
        expect(Math.abs(local.x)).toBeLessThanOrEqual(prim.halfX + 1e-7)
        expect(Math.abs(local.y)).toBeLessThanOrEqual(prim.halfY + 1e-7)
        expect(length(hit.normal)).toBeCloseTo(1, 7)
        expect(dot(hit.normal, ray.dir)).toBeLessThan(0)
      }
    }
  })
})

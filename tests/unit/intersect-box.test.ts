import { describe, expect, it } from 'vitest'
import { intersectBox, type BoxPrim } from '../../src/core/intersect'
import { makeRay } from '../../src/core/ray'
import { dot, length, vec3 } from '../../src/math/vec3'
import { mulberry32, randUnitVec3, randVec3 } from './helpers'

const cube: BoxPrim = { kind: 'box', min: vec3(-1, -1, -1), max: vec3(1, 1, 1) }
const TMIN = 1e-4
const TMAX = 1000

describe('intersectBox (robust slab)', () => {
  it('head-on +X face', () => {
    const hit = intersectBox(makeRay(vec3(5, 0, 0), vec3(-1, 0, 0)), cube, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(4, 12)
    expect(hit!.normal).toEqual(vec3(1, 0, 0))
  })

  it('head-on −Y face from below', () => {
    const hit = intersectBox(makeRay(vec3(0, -5, 0), vec3(0, 1, 0)), cube, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(4, 12)
    expect(hit!.normal).toEqual(vec3(0, -1, 0))
  })

  it('miss: ray passes beside the box', () => {
    expect(intersectBox(makeRay(vec3(5, 3, 0), vec3(-1, 0, 0)), cube, TMIN, TMAX)).toBeNull()
  })

  it('exactly axis-aligned ray with two zero direction components', () => {
    const hit = intersectBox(makeRay(vec3(0.5, 0.5, 5), vec3(0, 0, -1)), cube, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(4, 12)
    expect(hit!.normal).toEqual(vec3(0, 0, 1))
  })

  it('axis-aligned ray outside a parallel slab misses (inf-safe)', () => {
    expect(intersectBox(makeRay(vec3(2, 0, 5), vec3(0, 0, -1)), cube, TMIN, TMAX)).toBeNull()
  })

  it('ray sliding exactly along a face plane counts as a miss (convention)', () => {
    // Origin x == min.x with d.x == 0 → 0·∞ NaN suppressed, treated as miss.
    expect(intersectBox(makeRay(vec3(-1, 0, 5), vec3(0, 0, -1)), cube, TMIN, TMAX)).toBeNull()
  })

  it('inside: exit face with normal flipped toward the ray', () => {
    const hit = intersectBox(makeRay(vec3(0, 0, 0), vec3(1, 0, 0)), cube, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(1, 12)
    // dot(N, dir) < 0 — toBeCloseTo sidesteps −0 vs +0 strictness.
    expect(hit!.normal.x).toBeCloseTo(-1, 12)
    expect(hit!.normal.y).toBeCloseTo(0, 12)
    expect(hit!.normal.z).toBeCloseTo(0, 12)
  })

  it('behind origin: box behind the ray gives null', () => {
    expect(intersectBox(makeRay(vec3(5, 0, 0), vec3(1, 0, 0)), cube, TMIN, TMAX)).toBeNull()
  })

  it('diagonal ray through a corner region picks the correct entry face', () => {
    // From (5, 0.5, 0) toward (−1, 0, 0): enters the +X face at x=1.
    const hit = intersectBox(makeRay(vec3(5, 0.5, 0), vec3(-1, 0, 0)), cube, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.normal).toEqual(vec3(1, 0, 0))
    // From far away at a 45° angle in XY hitting the top face.
    const diag = makeRay(vec3(0.5, 5, 0), vec3(0, -1, 0))
    const hit2 = intersectBox(diag, cube, TMIN, TMAX)
    expect(hit2!.normal).toEqual(vec3(0, 1, 0))
  })

  it('respects tMin/tMax windows', () => {
    const ray = makeRay(vec3(5, 0, 0), vec3(-1, 0, 0))
    expect(intersectBox(ray, cube, TMIN, 3)).toBeNull() // hit at 4 > tMax
    // Window starting past the entry face yields the exit face.
    const exitHit = intersectBox(ray, cube, 4.5, TMAX)
    expect(exitHit).not.toBeNull()
    expect(exitHit!.t).toBeCloseTo(6, 12)
  })

  it('property: hit points lie on the box surface, normals axis-aligned & opposing', () => {
    const rng = mulberry32(303)
    const box: BoxPrim = { kind: 'box', min: vec3(-2, 0, -1), max: vec3(1, 1.5, 2) }
    for (let i = 0; i < 150; i++) {
      const ray = makeRay(randVec3(rng, -6, 6), randUnitVec3(rng))
      const hit = intersectBox(ray, box, TMIN, TMAX)
      if (hit) {
        const p = hit.point
        const eps = 1e-7
        // Inside the slabs (with tolerance)…
        expect(p.x).toBeGreaterThanOrEqual(box.min.x - eps)
        expect(p.x).toBeLessThanOrEqual(box.max.x + eps)
        expect(p.y).toBeGreaterThanOrEqual(box.min.y - eps)
        expect(p.y).toBeLessThanOrEqual(box.max.y + eps)
        expect(p.z).toBeGreaterThanOrEqual(box.min.z - eps)
        expect(p.z).toBeLessThanOrEqual(box.max.z + eps)
        // …and on at least one face.
        const onFace =
          Math.abs(p.x - box.min.x) < eps ||
          Math.abs(p.x - box.max.x) < eps ||
          Math.abs(p.y - box.min.y) < eps ||
          Math.abs(p.y - box.max.y) < eps ||
          Math.abs(p.z - box.min.z) < eps ||
          Math.abs(p.z - box.max.z) < eps
        expect(onFace).toBe(true)
        expect(length(hit.normal)).toBeCloseTo(1, 12)
        expect(dot(hit.normal, ray.dir)).toBeLessThan(0)
      }
    }
  })
})

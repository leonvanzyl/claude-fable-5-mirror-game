import { describe, expect, it } from 'vitest'
import { intersectCapsule, type CapsulePrim } from '../../src/core/intersect'
import { makeRay } from '../../src/core/ray'
import { add, dot, length, scale, sub, vec3, type Vec3 } from '../../src/math/vec3'
import { clamp } from '../../src/math/scalar'
import { mulberry32, randUnitVec3, randVec3 } from './helpers'

// Vertical capsule: segment (0,−1,0)→(0,1,0), radius 0.5.
const cap: CapsulePrim = { kind: 'capsule', a: vec3(0, -1, 0), b: vec3(0, 1, 0), radius: 0.5 }
const TMIN = 1e-4
const TMAX = 1000

/** Distance from point p to the segment a→b. */
function distToSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = sub(b, a)
  const t = clamp(dot(sub(p, a), ab) / dot(ab, ab), 0, 1)
  return length(sub(p, add(a, scale(ab, t))))
}

describe('intersectCapsule', () => {
  it('body hit: side-on ray at mid-height', () => {
    const hit = intersectCapsule(makeRay(vec3(5, 0, 0), vec3(-1, 0, 0)), cap, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(4.5, 12)
    expect(hit!.point.x).toBeCloseTo(0.5, 12)
    expect(hit!.normal.x).toBeCloseTo(1, 12)
    expect(hit!.normal.y).toBeCloseTo(0, 12)
  })

  it('cap hit: axis-parallel ray onto the top hemisphere (A ≈ 0 path)', () => {
    const hit = intersectCapsule(makeRay(vec3(0, 5, 0), vec3(0, -1, 0)), cap, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(3.5, 12) // top of capsule at y = 1.5
    expect(hit!.point.y).toBeCloseTo(1.5, 12)
    expect(hit!.normal.y).toBeCloseTo(1, 12)
  })

  it('cap hit: off-axis vertical ray onto the top hemisphere', () => {
    const hit = intersectCapsule(makeRay(vec3(0.3, 5, 0), vec3(0, -1, 0)), cap, TMIN, TMAX)
    expect(hit).not.toBeNull()
    // y = 1 + √(0.25 − 0.09) = 1.4 → t = 3.6
    expect(hit!.t).toBeCloseTo(3.6, 12)
    expect(hit!.normal.x).toBeCloseTo(0.6, 9)
    expect(hit!.normal.y).toBeCloseTo(0.8, 9)
  })

  it('cap-only hit: horizontal ray above the cylinder range', () => {
    const hit = intersectCapsule(makeRay(vec3(5, 1.2, 0), vec3(-1, 0, 0)), cap, TMIN, TMAX)
    expect(hit).not.toBeNull()
    const x = Math.sqrt(0.25 - 0.04) // √0.21 on the cap sphere at height 1.2
    expect(hit!.t).toBeCloseTo(5 - x, 9)
    expect(hit!.point.y).toBeCloseTo(1.2, 9)
  })

  it('miss: horizontal ray above the top cap', () => {
    expect(intersectCapsule(makeRay(vec3(5, 2, 0), vec3(-1, 0, 0)), cap, TMIN, TMAX)).toBeNull()
  })

  it('miss: axis-parallel ray offset beyond the radius', () => {
    expect(intersectCapsule(makeRay(vec3(1, 5, 0), vec3(0, -1, 0)), cap, TMIN, TMAX)).toBeNull()
  })

  it('inside: ray from the center exits the body with flipped normal', () => {
    const hit = intersectCapsule(makeRay(vec3(0, 0, 0), vec3(1, 0, 0)), cap, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(0.5, 12)
    expect(hit!.normal.x).toBeCloseTo(-1, 12) // dot(N, dir) < 0
  })

  it('inside near a cap: exits through the hemisphere', () => {
    const hit = intersectCapsule(makeRay(vec3(0, 1.2, 0), vec3(0, 1, 0)), cap, TMIN, TMAX)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(0.3, 12) // exits at y = 1.5
    expect(hit!.normal.y).toBeCloseTo(-1, 12)
  })

  it('behind origin gives null', () => {
    expect(intersectCapsule(makeRay(vec3(5, 0, 0), vec3(1, 0, 0)), cap, TMIN, TMAX)).toBeNull()
  })

  it('degenerate-ish: ray grazing the body tangentially', () => {
    const hit = intersectCapsule(makeRay(vec3(0.5, 0, 5), vec3(0, 0, -1)), cap, TMIN, TMAX)
    // Tangent at x = r: single contact point, normal ⟂ ray (or clean miss
    // is also acceptable — must not crash or return garbage).
    if (hit) {
      expect(Math.abs(dot(hit.normal, vec3(0, 0, -1)))).toBeLessThan(1e-6)
    }
  })

  it('property: hit points are at distance r from the segment', () => {
    const rng = mulberry32(606)
    const prim: CapsulePrim = {
      kind: 'capsule',
      a: vec3(-1, 0.5, -1),
      b: vec3(1, 2, 0.5),
      radius: 0.6,
    }
    for (let i = 0; i < 200; i++) {
      const ray = makeRay(randVec3(rng, -8, 8), randUnitVec3(rng))
      const hit = intersectCapsule(ray, prim, TMIN, TMAX)
      if (hit) {
        expect(Math.abs(distToSegment(hit.point, prim.a, prim.b) - prim.radius)).toBeLessThan(1e-7)
        expect(length(hit.normal)).toBeCloseTo(1, 7)
        expect(dot(hit.normal, ray.dir)).toBeLessThanOrEqual(1e-12)
      }
    }
  })
})

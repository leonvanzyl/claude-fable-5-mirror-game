import { describe, expect, it } from 'vitest'
import { EPS_T } from '../../src/core/constants'
import { nearestHit, type Primitive } from '../../src/core/intersect'
import { makeRay } from '../../src/core/ray'
import { vec3 } from '../../src/math/vec3'
import { miniChamber, periscope, unitSphere } from '../../src/levels/fixtures'

describe('nearestHit', () => {
  it('empty scene gives null', () => {
    expect(nearestHit(makeRay(vec3(0, 0, 5), vec3(0, 0, -1)), [])).toBeNull()
  })

  it('hits the unit-sphere fixture with the right primIndex', () => {
    const hit = nearestHit(makeRay(vec3(0, 0, 5), vec3(0, 0, -1)), unitSphere.prims)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(4, 12)
    expect(hit!.primIndex).toBe(0)
  })

  it('picks the nearer of two overlapping candidates', () => {
    const prims: Primitive[] = [
      { kind: 'sphere', center: vec3(0, 0, -4), radius: 1 },
      { kind: 'sphere', center: vec3(0, 0, 0), radius: 1 },
    ]
    const hit = nearestHit(makeRay(vec3(0, 0, 5), vec3(0, 0, -1)), prims)
    expect(hit).not.toBeNull()
    expect(hit!.primIndex).toBe(1) // nearer sphere wins regardless of order
    expect(hit!.t).toBeCloseTo(4, 12)
  })

  it('order independence: nearest wins even when listed first', () => {
    const prims: Primitive[] = [
      { kind: 'sphere', center: vec3(0, 0, 0), radius: 1 },
      { kind: 'sphere', center: vec3(0, 0, -4), radius: 1 },
    ]
    const hit = nearestHit(makeRay(vec3(0, 0, 5), vec3(0, 0, -1)), prims)
    expect(hit!.primIndex).toBe(0)
    expect(hit!.t).toBeCloseTo(4, 12)
  })

  it('a primitive inside another: nearest surface wins', () => {
    const prims: Primitive[] = [
      { kind: 'sphere', center: vec3(0, 0, 0), radius: 0.5 },
      { kind: 'box', min: vec3(-1, -1, -1), max: vec3(1, 1, 1) },
    ]
    const hit = nearestHit(makeRay(vec3(0, 0, 5), vec3(0, 0, -1)), prims)
    expect(hit!.primIndex).toBe(1) // box face at z=1 before sphere at z=0.5
    expect(hit!.t).toBeCloseTo(4, 12)
  })

  it('respects EPS_T: origin-on-surface self-hit is filtered', () => {
    const hit = nearestHit(makeRay(vec3(0, 0, 1), vec3(0, 0, -1)), unitSphere.prims)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(2, 12) // far side, not t=0
  })

  it('accepts hits just above EPS_T', () => {
    const prims: Primitive[] = [{ kind: 'plane', normal: vec3(0, 1, 0), d: 0 }]
    const hit = nearestHit(makeRay(vec3(0, EPS_T * 4, 0), vec3(0, -1, 0)), prims)
    expect(hit).not.toBeNull()
    expect(hit!.t).toBeCloseTo(EPS_T * 4, 9)
  })

  it('respects max distance', () => {
    const hit = nearestHit(makeRay(vec3(0, 0, 5), vec3(0, 0, -1)), unitSphere.prims, EPS_T, 3)
    expect(hit).toBeNull()
  })

  it('mini-chamber fixture: camera ray hits the back quad', () => {
    // Straight down −Z at quad height: passes over everything else and hits
    // the 3×2 quad at z = −2.
    const hit = nearestHit(makeRay(vec3(0, 1.5, 5), vec3(0, 0, -1)), miniChamber.prims)
    expect(hit).not.toBeNull()
    expect(hit!.primIndex).toBe(3)
    expect(hit!.t).toBeCloseTo(7, 9)
  })

  it('mini-chamber fixture: downward ray hits the floor plane', () => {
    const hit = nearestHit(makeRay(vec3(5, 3, 3), vec3(0, -1, 0)), miniChamber.prims)
    expect(hit).not.toBeNull()
    expect(hit!.primIndex).toBe(0)
    expect(hit!.t).toBeCloseTo(3, 9)
  })

  it('periscope fixture: emitter ray hits mirror A dead center', () => {
    const hit = nearestHit(makeRay(periscope.emitterOrigin, periscope.emitterDir), periscope.prims)
    expect(hit).not.toBeNull()
    expect(hit!.primIndex).toBe(0)
    expect(hit!.point.x).toBeCloseTo(2, 9)
    expect(hit!.point.y).toBeCloseTo(0, 9)
  })
})

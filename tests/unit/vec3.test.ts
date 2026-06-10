import { describe, expect, it } from 'vitest'
import {
  add,
  approxEqVec3,
  cross,
  distance,
  dot,
  length,
  lengthSq,
  lerpVec3,
  negate,
  normalize,
  scale,
  sub,
  vec3,
} from '../../src/math/vec3'
import { mulberry32, randUnitVec3, randVec3 } from './helpers'

describe('vec3', () => {
  it('add / sub / scale / negate componentwise', () => {
    expect(add(vec3(1, 2, 3), vec3(4, 5, 6))).toEqual(vec3(5, 7, 9))
    expect(sub(vec3(4, 5, 6), vec3(1, 2, 3))).toEqual(vec3(3, 3, 3))
    expect(scale(vec3(1, -2, 3), 2)).toEqual(vec3(2, -4, 6))
    expect(negate(vec3(1, -2, 3))).toEqual(vec3(-1, 2, -3))
  })

  it('dot: orthogonal vectors give 0, parallel give |a||b|', () => {
    expect(dot(vec3(1, 0, 0), vec3(0, 1, 0))).toBe(0)
    expect(dot(vec3(2, 0, 0), vec3(3, 0, 0))).toBe(6)
    expect(dot(vec3(1, 2, 3), vec3(4, -5, 6))).toBe(4 - 10 + 18)
  })

  it('cross is right-handed: x × y = z, y × z = x, z × x = y', () => {
    expect(cross(vec3(1, 0, 0), vec3(0, 1, 0))).toEqual(vec3(0, 0, 1))
    expect(cross(vec3(0, 1, 0), vec3(0, 0, 1))).toEqual(vec3(1, 0, 0))
    expect(cross(vec3(0, 0, 1), vec3(1, 0, 0))).toEqual(vec3(0, 1, 0))
  })

  it('cross(a,b) is orthogonal to both a and b (seeded random)', () => {
    const rng = mulberry32(12345)
    for (let i = 0; i < 50; i++) {
      const a = randVec3(rng, -10, 10)
      const b = randVec3(rng, -10, 10)
      const c = cross(a, b)
      expect(Math.abs(dot(c, a))).toBeLessThan(1e-9 * (1 + length(a) * length(b)))
      expect(Math.abs(dot(c, b))).toBeLessThan(1e-9 * (1 + length(a) * length(b)))
    }
  })

  it('length / lengthSq / distance', () => {
    expect(length(vec3(3, 4, 0))).toBe(5)
    expect(lengthSq(vec3(3, 4, 0))).toBe(25)
    expect(distance(vec3(1, 1, 1), vec3(4, 5, 1))).toBe(5)
  })

  it('normalize yields unit length; zero vector stays zero (no NaN)', () => {
    const n = normalize(vec3(3, 4, 0))
    expect(n.x).toBeCloseTo(0.6, 12)
    expect(n.y).toBeCloseTo(0.8, 12)
    expect(length(n)).toBeCloseTo(1, 12)
    expect(normalize(vec3(0, 0, 0))).toEqual(vec3(0, 0, 0))
  })

  it('random unit vectors have length 1', () => {
    const rng = mulberry32(7)
    for (let i = 0; i < 20; i++) {
      expect(length(randUnitVec3(rng))).toBeCloseTo(1, 12)
    }
  })

  it('lerpVec3 at 0, 1, and midpoint', () => {
    const a = vec3(0, 0, 0)
    const b = vec3(2, 4, 6)
    expect(lerpVec3(a, b, 0)).toEqual(a)
    expect(lerpVec3(a, b, 1)).toEqual(b)
    expect(lerpVec3(a, b, 0.5)).toEqual(vec3(1, 2, 3))
  })

  it('approxEqVec3 respects epsilon', () => {
    expect(approxEqVec3(vec3(1, 2, 3), vec3(1 + 1e-12, 2, 3))).toBe(true)
    expect(approxEqVec3(vec3(1, 2, 3), vec3(1.1, 2, 3))).toBe(false)
  })
})

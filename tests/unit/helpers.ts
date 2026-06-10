/** Shared helpers for unit tests (not a spec file — no tests here). */
import type { Vec3 } from '../../src/math/vec3'
import { normalize, vec3 } from '../../src/math/vec3'

/** Deterministic seeded RNG (mulberry32) for property tests. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function randInRange(rng: () => number, lo: number, hi: number): number {
  return lo + (hi - lo) * rng()
}

export function randVec3(rng: () => number, lo: number, hi: number): Vec3 {
  return vec3(randInRange(rng, lo, hi), randInRange(rng, lo, hi), randInRange(rng, lo, hi))
}

/** Uniform-ish random unit vector (rejection-free, fine for tests). */
export function randUnitVec3(rng: () => number): Vec3 {
  const z = randInRange(rng, -1, 1)
  const phi = randInRange(rng, 0, Math.PI * 2)
  const r = Math.sqrt(Math.max(0, 1 - z * z))
  return normalize(vec3(r * Math.cos(phi), r * Math.sin(phi), z))
}

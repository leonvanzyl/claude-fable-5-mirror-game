/**
 * Law of reflection: R = D − 2·dot(D, N)·N (REQUIREMENTS §6).
 * Used identically for visual mirror bounces (WGSL port), the gameplay beam
 * (CPU), and metallic shading direction. Pure module.
 */
import type { Vec3 } from '../math/vec3'
import { dot, scale, sub } from '../math/vec3'

/** D and N must be unit vectors; the result is then unit length. */
export function reflect(d: Vec3, n: Vec3): Vec3 {
  return sub(d, scale(n, 2 * dot(d, n)))
}

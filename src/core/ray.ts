/** Ray P(t) = O + t·D with D normalized. Pure module (REQUIREMENTS §4). */
import type { Vec3 } from '../math/vec3'
import { add, normalize, scale } from '../math/vec3'

export interface Ray {
  origin: Vec3
  /** Unit direction. */
  dir: Vec3
}

/** Build a ray, normalizing the direction. */
export function makeRay(origin: Vec3, dir: Vec3): Ray {
  return { origin, dir: normalize(dir) }
}

export function rayAt(ray: Ray, t: number): Vec3 {
  return add(ray.origin, scale(ray.dir, t))
}

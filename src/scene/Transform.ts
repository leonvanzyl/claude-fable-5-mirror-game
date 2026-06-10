/** TRS transform for scene entities. Pure module. */
import type { Quat } from '../math/quat'
import { quatIdentity } from '../math/quat'
import type { Vec3 } from '../math/vec3'
import { vec3 } from '../math/vec3'

export interface Transform {
  position: Vec3
  rotation: Quat
  /** Used where meaningful (boxes); spheres/discs/capsules carry radii. */
  scale: Vec3
}

export function identityTransform(): Transform {
  return { position: vec3(0, 0, 0), rotation: quatIdentity(), scale: vec3(1, 1, 1) }
}

/**
 * Screen point → world ray → picked entity (Feature 09 R1).
 *
 * The ray uses the SAME camera-basis formula as the shader ray-gen
 * (REQUIREMENTS §6) via primaryRay, and intersection reuses the F02 kernel —
 * no new intersection code. Only PICKABLE-flagged entities participate.
 */
import { nearestHit, type Primitive } from '../core/intersect'
import type { CameraBasis } from '../gpu/layout'
import { FLAG_PICKABLE, toPrimitive, type Entity } from '../scene/Entity'
import { primaryRay } from '../scene/cameraBasis'
import type { Scene } from '../scene/Scene'

/**
 * Pick the nearest PICKABLE entity under canvas pixel (px, py).
 * Returns the entity id or null.
 */
export function pickEntity(
  scene: Scene,
  camera: CameraBasis,
  px: number,
  py: number,
  width: number,
  height: number,
): number | null {
  const pickables: Entity[] = []
  const prims: Primitive[] = []
  for (const e of scene.entities) {
    if ((e.flags & FLAG_PICKABLE) !== 0) {
      pickables.push(e)
      prims.push(toPrimitive(e))
    }
  }
  if (prims.length === 0) return null

  const ray = primaryRay(camera, px, py, width, height)
  const hit = nearestHit(ray, prims)
  return hit ? pickables[hit.primIndex]!.id : null
}

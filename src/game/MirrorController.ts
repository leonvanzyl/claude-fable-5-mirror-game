/**
 * Mirror selection + rotation (Feature 09 R2/R3): one DOF — yaw about
 * world-Y — continuous, no snapping. Every change updates the entity
 * quaternion and notifies the game (which re-sims the beam and bumps
 * sceneVersion).
 */
import { quatFromAxisAngle } from '../math/quat'
import { vec3 } from '../math/vec3'
import { FLAG_SELECTED } from '../scene/Entity'
import type { Scene } from '../scene/Scene'
import type { LevelData } from '../levels/level1'

export class MirrorController {
  private yaws = new Map<number, number>()
  private selected: number | null = null

  constructor(
    private readonly scene: Scene,
    private readonly mirrors: LevelData['mirrors'],
    /** Called after any yaw change (re-sim + version bump live here). */
    private readonly onChange: () => void,
  ) {
    for (const m of mirrors) this.yaws.set(m.entityId, m.initialYaw)
  }

  get selectedId(): number | null {
    return this.selected
  }

  isMirror(id: number): boolean {
    return this.yaws.has(id)
  }

  getYaw(id: number): number | undefined {
    return this.yaws.get(id)
  }

  /** Select a mirror (or null/non-mirror to deselect). Updates SELECTED bits. */
  select(id: number | null): void {
    const next = id !== null && this.yaws.has(id) ? id : null
    if (next === this.selected) return
    if (this.selected !== null) {
      const prev = this.scene.get(this.selected)
      if (prev) prev.flags &= ~FLAG_SELECTED
    }
    if (next !== null) {
      const entity = this.scene.get(next)
      if (entity) entity.flags |= FLAG_SELECTED
    }
    this.selected = next
    this.scene.bumpVersion() // the pulsing tint is GPU-visible state
  }

  /** Rotate the selected mirror by a yaw delta (radians). */
  rotateBy(deltaYaw: number): void {
    if (this.selected === null || deltaYaw === 0) return
    this.setYaw(this.selected, this.yaws.get(this.selected)! + deltaYaw)
  }

  /** Set a mirror's absolute yaw (also the hook's setMirrorAngle path). */
  setYaw(id: number, yaw: number): void {
    if (!this.yaws.has(id)) return
    const entity = this.scene.get(id)
    if (!entity) return
    this.yaws.set(id, yaw)
    entity.transform.rotation = quatFromAxisAngle(vec3(0, 1, 0), yaw)
    this.scene.bumpVersion()
    this.onChange()
  }

  /** Restore all mirrors to their initial yaws and clear the selection. */
  reset(): void {
    this.select(null)
    for (const m of this.mirrors) {
      const entity = this.scene.get(m.entityId)
      if (!entity) continue
      this.yaws.set(m.entityId, m.initialYaw)
      entity.transform.rotation = quatFromAxisAngle(vec3(0, 1, 0), m.initialYaw)
    }
    this.scene.bumpVersion()
    this.onChange()
  }
}

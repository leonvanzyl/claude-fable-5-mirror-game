import { describe, expect, it } from 'vitest'
import { simulateBeam } from '../../src/game/BeamSimulator'
import { MirrorController } from '../../src/game/MirrorController'
import { PuzzleSystem } from '../../src/game/PuzzleSystem'
import { buildLevel1 } from '../../src/levels/level1'
import { quatRotate } from '../../src/math/quat'
import { vec3 } from '../../src/math/vec3'
import { FLAG_SELECTED } from '../../src/scene/Entity'

function fakeBeam(hitReceiver: boolean) {
  return { segments: [], hitReceiver, terminal: 'absorbed' as const }
}

describe('PuzzleSystem (F09 R4)', () => {
  it('transitions playing → won only on hitReceiver', () => {
    const p = new PuzzleSystem()
    expect(p.state).toBe('playing')
    expect(p.locked).toBe(false)
    expect(p.onBeamUpdate(fakeBeam(false))).toBe(false)
    expect(p.state).toBe('playing')
    expect(p.onBeamUpdate(fakeBeam(true))).toBe(true)
    expect(p.state).toBe('won')
    expect(p.locked).toBe(true)
  })

  it('win latches: further updates do not re-trigger or unlatch', () => {
    const p = new PuzzleSystem()
    p.onBeamUpdate(fakeBeam(true))
    expect(p.onBeamUpdate(fakeBeam(true))).toBe(false) // no double-trigger
    expect(p.onBeamUpdate(fakeBeam(false))).toBe(false)
    expect(p.state).toBe('won')
  })

  it('reset restores playing', () => {
    const p = new PuzzleSystem()
    p.onBeamUpdate(fakeBeam(true))
    p.reset()
    expect(p.state).toBe('playing')
    expect(p.locked).toBe(false)
  })
})

describe('MirrorController (F09 R2/R3)', () => {
  it('select sets/moves/clears the SELECTED flag and bumps the version', () => {
    const level = buildLevel1()
    const ctl = new MirrorController(level.scene, level.mirrors, () => {})
    const m1 = level.scene.get(level.mirrors[0]!.entityId)!
    const m2 = level.scene.get(level.mirrors[1]!.entityId)!

    const v0 = level.scene.version
    ctl.select(m1.id)
    expect(m1.flags & FLAG_SELECTED).toBe(FLAG_SELECTED)
    expect(level.scene.version).toBeGreaterThan(v0)

    ctl.select(m2.id)
    expect(m1.flags & FLAG_SELECTED).toBe(0)
    expect(m2.flags & FLAG_SELECTED).toBe(FLAG_SELECTED)

    ctl.select(null)
    expect(m2.flags & FLAG_SELECTED).toBe(0)
    expect(ctl.selectedId).toBeNull()
  })

  it('selecting a non-mirror id deselects', () => {
    const level = buildLevel1()
    const ctl = new MirrorController(level.scene, level.mirrors, () => {})
    ctl.select(level.mirrors[0]!.entityId)
    ctl.select(level.receiver.entityId) // not a mirror
    expect(ctl.selectedId).toBeNull()
  })

  it('rotateBy updates the entity quaternion (yaw about world-Y)', () => {
    const level = buildLevel1()
    let changes = 0
    const ctl = new MirrorController(level.scene, level.mirrors, () => changes++)
    const m1 = level.scene.get(level.mirrors[0]!.entityId)!
    ctl.select(m1.id)
    const yaw0 = ctl.getYaw(m1.id)!
    ctl.rotateBy(0.25)
    expect(ctl.getYaw(m1.id)).toBeCloseTo(yaw0 + 0.25, 12)
    expect(changes).toBe(1)
    // The quad's world normal matches the yaw convention (sin, 0, cos).
    const n = quatRotate(m1.transform.rotation, vec3(0, 0, 1))
    expect(n.x).toBeCloseTo(Math.sin(yaw0 + 0.25), 9)
    expect(n.z).toBeCloseTo(Math.cos(yaw0 + 0.25), 9)
  })

  it('rotateBy without a selection is a no-op', () => {
    const level = buildLevel1()
    let changes = 0
    const ctl = new MirrorController(level.scene, level.mirrors, () => changes++)
    ctl.rotateBy(1)
    expect(changes).toBe(0)
  })

  it('reset restores initial yaws, clears selection, notifies once', () => {
    const level = buildLevel1()
    let changes = 0
    const ctl = new MirrorController(level.scene, level.mirrors, () => changes++)
    ctl.select(level.mirrors[0]!.entityId)
    ctl.rotateBy(1.0)
    ctl.reset()
    expect(ctl.selectedId).toBeNull()
    expect(ctl.getYaw(level.mirrors[0]!.entityId)).toBe(level.mirrors[0]!.initialYaw)
    expect(changes).toBe(2) // rotateBy + reset

    // And the restored level solves identically to a fresh one.
    const result = simulateBeam(
      { prims: level.scene.primitives(), flags: level.scene.entities.map((e) => e.flags) },
      level.emitter.origin,
      level.emitter.dir,
    )
    expect(result.hitReceiver).toBe(false)
  })

  it('setYaw drives the full solve (the programmatic path)', () => {
    const level = buildLevel1()
    const ctl = new MirrorController(level.scene, level.mirrors, () => {})
    for (const m of level.mirrors) ctl.setYaw(m.entityId, m.solutionYaw)
    const result = simulateBeam(
      { prims: level.scene.primitives(), flags: level.scene.entities.map((e) => e.flags) },
      level.emitter.origin,
      level.emitter.dir,
    )
    expect(result.hitReceiver).toBe(true)
  })
})

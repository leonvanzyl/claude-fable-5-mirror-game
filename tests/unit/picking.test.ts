import { describe, expect, it } from 'vitest'
import { pickEntity } from '../../src/game/PickingSystem'
import { buildLevel1, MIRROR1_POS } from '../../src/levels/level1'
import { vec3 } from '../../src/math/vec3'
import { FLAG_PICKABLE } from '../../src/scene/Entity'
import { basisFromLookAt } from '../../src/scene/cameraBasis'
import { Scene } from '../../src/scene/Scene'
import { identityTransform } from '../../src/scene/Transform'

const W = 200
const H = 200

describe('PickingSystem (F09 R1)', () => {
  it('picks the mirror under a head-on center pixel', () => {
    const level = buildLevel1()
    const cam = basisFromLookAt(
      vec3(MIRROR1_POS.x, MIRROR1_POS.y, MIRROR1_POS.z + 5),
      MIRROR1_POS,
      Math.PI / 3,
      1,
    )
    const picked = pickEntity(level.scene, cam, W / 2, H / 2, W, H)
    expect(picked).toBe(level.mirrors[0]!.entityId)
  })

  it('returns null on a miss (empty corner of the view)', () => {
    const level = buildLevel1()
    const cam = basisFromLookAt(vec3(0, 1.6, 5.5), MIRROR1_POS, Math.PI / 3, 1)
    expect(pickEntity(level.scene, cam, 1, 1, W, H)).toBeNull()
  })

  it('picks the nearer of two pickables along the ray', () => {
    const scene = new Scene()
    const far = scene.add({
      transform: { ...identityTransform(), position: vec3(0, 0, -2) },
      shape: { kind: 'quad', halfX: 1, halfY: 1 },
      flags: FLAG_PICKABLE,
    })
    const near = scene.add({
      transform: { ...identityTransform(), position: vec3(0, 0, 0) },
      shape: { kind: 'quad', halfX: 1, halfY: 1 },
      flags: FLAG_PICKABLE,
    })
    void far
    const cam = basisFromLookAt(vec3(0, 0, 5), vec3(0, 0, 0), Math.PI / 3, 1)
    expect(pickEntity(scene, cam, W / 2, H / 2, W, H)).toBe(near.id)
  })

  it('non-pickable geometry never blocks a pick (clicks pass through)', () => {
    const scene = new Scene()
    scene.add({
      // Big wall in front, NOT pickable.
      transform: { ...identityTransform(), position: vec3(0, 0, 2) },
      shape: { kind: 'quad', halfX: 5, halfY: 5 },
    })
    const mirror = scene.add({
      transform: { ...identityTransform(), position: vec3(0, 0, 0) },
      shape: { kind: 'quad', halfX: 1, halfY: 1 },
      flags: FLAG_PICKABLE,
    })
    const cam = basisFromLookAt(vec3(0, 0, 5), vec3(0, 0, 0), Math.PI / 3, 1)
    expect(pickEntity(scene, cam, W / 2, H / 2, W, H)).toBe(mirror.id)
  })

  it('returns null when nothing is pickable', () => {
    const scene = new Scene()
    scene.add({
      transform: identityTransform(),
      shape: { kind: 'sphere', radius: 1 },
    })
    const cam = basisFromLookAt(vec3(0, 0, 5), vec3(0, 0, 0), Math.PI / 3, 1)
    expect(pickEntity(scene, cam, W / 2, H / 2, W, H)).toBeNull()
  })
})

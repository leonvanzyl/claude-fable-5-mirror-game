import { describe, expect, it } from 'vitest'
import {
  FLAG_BEAM_SEGMENT,
  FLAG_EMITTER,
  FLAG_MIRROR,
  FLAG_PICKABLE,
  FLAG_RECEIVER,
  FLAG_SELECTED,
  toPrimitive,
} from '../../src/scene/Entity'
import { Scene } from '../../src/scene/Scene'
import { identityTransform } from '../../src/scene/Transform'
import { quatFromAxisAngle } from '../../src/math/quat'
import { approxEqVec3, vec3 } from '../../src/math/vec3'

describe('entity flags bitfield (REQUIREMENTS §5.2)', () => {
  it('locks the reserved values', () => {
    expect(FLAG_MIRROR).toBe(1)
    expect(FLAG_EMITTER).toBe(2)
    expect(FLAG_RECEIVER).toBe(4)
    expect(FLAG_PICKABLE).toBe(8)
    expect(FLAG_BEAM_SEGMENT).toBe(16)
    expect(FLAG_SELECTED).toBe(32)
  })
})

describe('Scene registry', () => {
  it('assigns unique ids and counts prims', () => {
    const scene = new Scene()
    const a = scene.add({ transform: identityTransform(), shape: { kind: 'sphere', radius: 1 } })
    const b = scene.add({ transform: identityTransform(), shape: { kind: 'disc', radius: 1 } })
    expect(a.id).not.toBe(b.id)
    expect(scene.primCount).toBe(2)
    expect(scene.get(a.id)).toBe(a)
    expect(scene.get(999)).toBeUndefined()
  })

  it('bumps version on add and on explicit mutation', () => {
    const scene = new Scene()
    const v0 = scene.version
    const e = scene.add({ transform: identityTransform(), shape: { kind: 'sphere', radius: 1 } })
    expect(scene.version).toBeGreaterThan(v0)
    const v1 = scene.version
    e.transform.position.x = 5
    scene.bumpVersion()
    expect(scene.version).toBeGreaterThan(v1)
  })

  it('primitives() is index-aligned with entities', () => {
    const scene = new Scene()
    scene.add({ transform: identityTransform(), shape: { kind: 'sphere', radius: 2 } })
    scene.add({ transform: identityTransform(), shape: { kind: 'plane', normal: vec3(0, 1, 0), d: 0 } })
    const prims = scene.primitives()
    expect(prims[0]!.kind).toBe('sphere')
    expect(prims[1]!.kind).toBe('plane')
  })
})

describe('toPrimitive world-space resolution', () => {
  it('sphere: center = transform position', () => {
    const p = toPrimitive({
      id: 1,
      transform: { ...identityTransform(), position: vec3(1, 2, 3) },
      shape: { kind: 'sphere', radius: 0.5 },
      materialIdx: 0,
      flags: 0,
    })
    expect(p).toEqual({ kind: 'sphere', center: vec3(1, 2, 3), radius: 0.5 })
  })

  it('box: AABB = position ± halfExtents·scale', () => {
    const p = toPrimitive({
      id: 1,
      transform: { position: vec3(1, 1, 1), rotation: identityTransform().rotation, scale: vec3(2, 1, 1) },
      shape: { kind: 'box', halfExtents: vec3(0.5, 1, 1.5) },
      materialIdx: 0,
      flags: 0,
    })
    expect(p.kind).toBe('box')
    if (p.kind === 'box') {
      expect(p.min).toEqual(vec3(0, 0, -0.5))
      expect(p.max).toEqual(vec3(2, 2, 2.5))
    }
  })

  it('quad/disc carry the transform rotation', () => {
    const rot = quatFromAxisAngle(vec3(0, 1, 0), Math.PI / 4)
    const p = toPrimitive({
      id: 1,
      transform: { position: vec3(0, 2, -4), rotation: rot, scale: vec3(1, 1, 1) },
      shape: { kind: 'quad', halfX: 3, halfY: 2 },
      materialIdx: 0,
      flags: 0,
    })
    expect(p.kind).toBe('quad')
    if (p.kind === 'quad') {
      expect(p.rotation).toBe(rot)
      expect(p.halfX).toBe(3)
      expect(p.halfY).toBe(2)
    }
  })

  it('capsule: endpoints from rotated local Y axis', () => {
    // Rotated 90° about Z: local +Y becomes −X… (right-hand rule: +Y → -X).
    const rot = quatFromAxisAngle(vec3(0, 0, 1), Math.PI / 2)
    const p = toPrimitive({
      id: 1,
      transform: { position: vec3(0, 1, 0), rotation: rot, scale: vec3(1, 1, 1) },
      shape: { kind: 'capsule', halfHeight: 2, radius: 0.3 },
      materialIdx: 0,
      flags: 0,
    })
    expect(p.kind).toBe('capsule')
    if (p.kind === 'capsule') {
      expect(approxEqVec3(p.a, vec3(2, 1, 0), 1e-9)).toBe(true)
      expect(approxEqVec3(p.b, vec3(-2, 1, 0), 1e-9)).toBe(true)
      expect(p.radius).toBe(0.3)
    }
  })

  it('vertical capsule (identity rotation)', () => {
    const p = toPrimitive({
      id: 1,
      transform: { ...identityTransform(), position: vec3(3.2, 1.2, 1.8) },
      shape: { kind: 'capsule', halfHeight: 0.8, radius: 0.4 },
      materialIdx: 0,
      flags: 0,
    })
    if (p.kind === 'capsule') {
      expect(approxEqVec3(p.a, vec3(3.2, 0.4, 1.8), 1e-9)).toBe(true)
      expect(approxEqVec3(p.b, vec3(3.2, 2.0, 1.8), 1e-9)).toBe(true)
    }
  })
})

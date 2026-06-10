import { describe, expect, it } from 'vitest'
import { EPS_OFFSET, MAX_RAY_DIST } from '../../src/core/constants'
import type { Primitive } from '../../src/core/intersect'
import {
  beamDisplaySegments,
  MAX_BEAM_SEGMENTS,
  simulateBeam,
  type BeamScene,
} from '../../src/game/BeamSimulator'
import { buildLevel1 } from '../../src/levels/level1'
import { periscope } from '../../src/levels/fixtures'
import { quatFromAxisAngle, quatFromUnitVectors } from '../../src/math/quat'
import { distance, vec3 } from '../../src/math/vec3'
import { FLAG_BEAM_SEGMENT, FLAG_MIRROR, FLAG_RECEIVER } from '../../src/scene/Entity'

// EPS_OFFSET nudges each bounce origin off the mirror surface, so endpoints
// deviate from the ideal path by ≤ a few offsets.
const PATH_TOL = 5e-3

describe('BeamSimulator (F08)', () => {
  it('periscope fixture: hand-computed endpoints, receiver hit', () => {
    const scene: BeamScene = {
      prims: periscope.prims,
      flags: [FLAG_MIRROR, FLAG_MIRROR, FLAG_RECEIVER],
    }
    const result = simulateBeam(scene, periscope.emitterOrigin, periscope.emitterDir)
    expect(result.terminal).toBe('receiver')
    expect(result.hitReceiver).toBe(true)
    expect(result.segments).toHaveLength(3)

    // expectedPath = [(0,0,0), (2,0,0), (2,2,0), (5,2,0)]
    const path = periscope.expectedPath
    for (let i = 0; i < 3; i++) {
      expect(distance(result.segments[i]![0], path[i]!)).toBeLessThan(PATH_TOL)
      expect(distance(result.segments[i]![1], path[i + 1]!)).toBeLessThan(PATH_TOL)
    }
  })

  it('max-bounce cutoff at 16 between parallel mirrors', () => {
    const scene: BeamScene = {
      prims: [
        { kind: 'quad', center: vec3(0, 0, 1), rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(0, 0, -1)), halfX: 5, halfY: 5 },
        { kind: 'quad', center: vec3(0, 0, -1), rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(0, 0, 1)), halfX: 5, halfY: 5 },
      ],
      flags: [FLAG_MIRROR, FLAG_MIRROR],
    }
    const result = simulateBeam(scene, vec3(0, 0, 0), vec3(0, 0, 1))
    expect(result.segments).toHaveLength(MAX_BEAM_SEGMENTS)
    expect(result.terminal).toBe('maxBounce')
    expect(result.hitReceiver).toBe(false)
  })

  it('absorber stops the beam in one segment', () => {
    const scene: BeamScene = {
      prims: [{ kind: 'plane', normal: vec3(-1, 0, 0), d: -4 }],
      flags: [0],
    }
    const result = simulateBeam(scene, vec3(0, 0, 0), vec3(1, 0, 0))
    expect(result.terminal).toBe('absorbed')
    expect(result.segments).toHaveLength(1)
    expect(result.segments[0]![1].x).toBeCloseTo(4, 9)
  })

  it('hitReceiver false when the beam misses the receiver', () => {
    const scene: BeamScene = {
      prims: [
        { kind: 'disc', center: vec3(4, 3, 0), rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(-1, 0, 0)), radius: 0.5 },
        { kind: 'plane', normal: vec3(-1, 0, 0), d: -6 },
      ],
      flags: [FLAG_RECEIVER, 0],
    }
    // Fires straight +X at y=0; the receiver is up at y=3.
    const result = simulateBeam(scene, vec3(0, 0, 0), vec3(1, 0, 0))
    expect(result.hitReceiver).toBe(false)
    expect(result.terminal).toBe('absorbed')
  })

  it('escapes an empty scene with one capped segment', () => {
    const result = simulateBeam({ prims: [], flags: [] }, vec3(0, 0, 0), vec3(0, 1, 0))
    expect(result.terminal).toBe('escaped')
    expect(result.segments).toHaveLength(1)
    expect(result.segments[0]![1].y).toBeCloseTo(MAX_RAY_DIST, 6)
  })

  it('ignores BEAM_SEGMENT prims (re-sim never collides with old beams)', () => {
    const scene: BeamScene = {
      prims: [
        { kind: 'capsule', a: vec3(2, -1, 0), b: vec3(2, 1, 0), radius: 0.5 }, // old beam
        { kind: 'plane', normal: vec3(-1, 0, 0), d: -5 },
      ],
      flags: [FLAG_BEAM_SEGMENT, 0],
    }
    const result = simulateBeam(scene, vec3(0, 0, 0), vec3(1, 0, 0))
    expect(result.segments).toHaveLength(1)
    expect(result.segments[0]![1].x).toBeCloseTo(5, 9) // through the capsule
  })

  it('is deterministic: two runs produce deep-equal segments', () => {
    const scene: BeamScene = {
      prims: periscope.prims,
      flags: [FLAG_MIRROR, FLAG_MIRROR, FLAG_RECEIVER],
    }
    const a = simulateBeam(scene, periscope.emitterOrigin, periscope.emitterDir)
    const b = simulateBeam(scene, periscope.emitterOrigin, periscope.emitterDir)
    expect(a).toEqual(b)
  })

  it('beamDisplaySegments shortens both ends', () => {
    const result = simulateBeam({ prims: [], flags: [] }, vec3(0, 0, 0), vec3(1, 0, 0))
    const display = beamDisplaySegments(result)
    expect(display[0]![0].x).toBeCloseTo(2 * EPS_OFFSET, 9)
    expect(display[0]![1].x).toBeCloseTo(MAX_RAY_DIST - 2 * EPS_OFFSET, 6)
  })
})

describe('level1 beam staging (F08 R5)', () => {
  function beamScene(level: ReturnType<typeof buildLevel1>): BeamScene {
    return {
      prims: level.scene.primitives(),
      flags: level.scene.entities.map((e) => e.flags),
    }
  }

  it('initial mirror angles stage a visible miss', () => {
    const level = buildLevel1()
    const result = simulateBeam(beamScene(level), level.emitter.origin, level.emitter.dir)
    expect(result.hitReceiver).toBe(false)
    expect(result.segments.length).toBeGreaterThanOrEqual(2) // it does hit M1
  })

  it('solution yaws route the beam to the receiver in 3 segments', () => {
    const level = buildLevel1()
    for (const m of level.mirrors) {
      const entity = level.scene.get(m.entityId)!
      entity.transform.rotation = quatFromAxisAngle(vec3(0, 1, 0), m.solutionYaw)
    }
    level.scene.bumpVersion()
    const result = simulateBeam(beamScene(level), level.emitter.origin, level.emitter.dir)
    expect(result.hitReceiver).toBe(true)
    expect(result.terminal).toBe('receiver')
    expect(result.segments).toHaveLength(3) // emitter→M1, M1→M2, M2→receiver
  })
})

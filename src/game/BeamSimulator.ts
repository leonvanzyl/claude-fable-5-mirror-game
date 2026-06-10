/**
 * The deterministic gameplay beam (Feature 08). Gameplay truth is CPU and
 * deterministic; the renderer only DISPLAYS it. Consumes core/intersect and
 * core/reflect directly — never a private copy (pairing rule §5.4).
 *
 * Pure module: imports only math/core/scene types (vitest-friendly).
 */
import { EPS_OFFSET, MAX_RAY_DIST } from '../core/constants'
import { nearestHit, type Primitive } from '../core/intersect'
import { reflect } from '../core/reflect'
import { add, normalize, scale, type Vec3 } from '../math/vec3'
import { FLAG_BEAM_SEGMENT, FLAG_MIRROR, FLAG_RECEIVER } from '../scene/Entity'

export const MAX_BEAM_SEGMENTS = 16

export interface BeamScene {
  /** Index-aligned primitive + flags lists (Scene provides both). */
  prims: readonly Primitive[]
  flags: readonly number[]
}

export type BeamTerminal = 'absorbed' | 'receiver' | 'maxBounce' | 'escaped'

export interface BeamResult {
  segments: [Vec3, Vec3][]
  hitReceiver: boolean
  terminal: BeamTerminal
}

/**
 * Trace the beam: emitter → nearest hit → reflect ONLY on MIRROR-flagged
 * prims → stop on anything else. Receiver detection = the nearest-hit
 * primitive IS the receiver (single code path, no proximity heuristics).
 * Beam-segment capsules themselves are excluded from the trace (a re-sim
 * must never collide with the previous beam's display geometry).
 */
export function simulateBeam(
  scene: BeamScene,
  origin: Vec3,
  dir: Vec3,
  maxSegments: number = MAX_BEAM_SEGMENTS,
): BeamResult {
  // The display tail has exactly MAX_BEAM_SEGMENTS slots — a level can ask
  // for fewer bounces but never more.
  const segmentCap = Math.min(maxSegments, MAX_BEAM_SEGMENTS)
  // Filter out display-only beam capsules, keeping original flag alignment.
  const prims: Primitive[] = []
  const flags: number[] = []
  for (let i = 0; i < scene.prims.length; i++) {
    if ((scene.flags[i]! & FLAG_BEAM_SEGMENT) !== 0) continue
    prims.push(scene.prims[i]!)
    flags.push(scene.flags[i]!)
  }

  const segments: [Vec3, Vec3][] = []
  let o = origin
  let d = normalize(dir)

  while (segments.length < segmentCap) {
    const hit = nearestHit({ origin: o, dir: d }, prims)
    if (!hit) {
      segments.push([o, add(o, scale(d, MAX_RAY_DIST))])
      return { segments, hitReceiver: false, terminal: 'escaped' }
    }

    segments.push([o, hit.point])
    const hitFlags = flags[hit.primIndex]!

    if ((hitFlags & FLAG_RECEIVER) !== 0) {
      return { segments, hitReceiver: true, terminal: 'receiver' }
    }
    if ((hitFlags & FLAG_MIRROR) !== 0) {
      d = reflect(d, hit.normal)
      o = add(hit.point, scale(hit.normal, EPS_OFFSET))
      continue
    }
    return { segments, hitReceiver: false, terminal: 'absorbed' }
  }
  return { segments, hitReceiver: false, terminal: 'maxBounce' }
}

/**
 * Display geometry for the beam: each segment shortened a hair at both ends
 * so capsules never z-fight or self-shadow the surfaces they touch.
 */
export function beamDisplaySegments(result: BeamResult, shorten = 2 * EPS_OFFSET): [Vec3, Vec3][] {
  return result.segments.map(([a, b]) => {
    const ab = normalize({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z })
    return [add(a, scale(ab, shorten)), add(b, scale(ab, -shorten))] as [Vec3, Vec3]
  })
}

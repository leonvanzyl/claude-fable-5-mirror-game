/**
 * Tiny hand-built scenes shared by vitest (F02+) and the GPU/CPU parity
 * harness (F04). Geometry is chosen so expected hits are hand-derivable.
 */
import { quatFromUnitVectors, quatIdentity } from '../math/quat'
import type { Vec3 } from '../math/vec3'
import { vec3 } from '../math/vec3'
import type { Primitive } from '../core/intersect'

export interface FixtureScene {
  name: string
  prims: Primitive[]
}

/** Single unit sphere at the origin — the simplest possible scene. */
export const unitSphere: FixtureScene = {
  name: 'unit-sphere',
  prims: [{ kind: 'sphere', center: vec3(0, 0, 0), radius: 1 }],
}

const SQRT1_2 = Math.SQRT1_2

/**
 * Two-mirror periscope with exact hand-computed beam endpoints.
 *
 * A beam from (0,0,0) traveling +X:
 *   hits mirror A at (2,0,0) — normal (−1,1,0)/√2 → reflects to +Y
 *   hits mirror B at (2,2,0) — normal (1,−1,0)/√2 → reflects to +X
 *   hits the target disc at (5,2,0) — normal (−1,0,0) → stops.
 * Expected path: (0,0,0) → (2,0,0) → (2,2,0) → (5,2,0).
 */
export const periscope: FixtureScene & {
  emitterOrigin: Vec3
  emitterDir: Vec3
  expectedPath: Vec3[]
} = {
  name: 'periscope',
  prims: [
    {
      kind: 'quad',
      center: vec3(2, 0, 0),
      rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(-SQRT1_2, SQRT1_2, 0)),
      halfX: 0.6,
      halfY: 0.6,
    },
    {
      kind: 'quad',
      center: vec3(2, 2, 0),
      rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(SQRT1_2, -SQRT1_2, 0)),
      halfX: 0.6,
      halfY: 0.6,
    },
    {
      kind: 'disc',
      center: vec3(5, 2, 0),
      rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(-1, 0, 0)),
      radius: 0.5,
    },
  ],
  emitterOrigin: vec3(0, 0, 0),
  emitterDir: vec3(1, 0, 0),
  expectedPath: [vec3(0, 0, 0), vec3(2, 0, 0), vec3(2, 2, 0), vec3(5, 2, 0)],
}

/**
 * Mixed-primitive mini-chamber containing all six primitive kinds — the
 * parity harness scene (F04): every WGSL intersection function gets coverage
 * from a single camera view.
 */
export const miniChamber: FixtureScene = {
  name: 'mini-chamber',
  prims: [
    // Floor: y = 0.
    { kind: 'plane', normal: vec3(0, 1, 0), d: 0 },
    { kind: 'sphere', center: vec3(-1.2, 0.8, 0), radius: 0.8 },
    { kind: 'box', min: vec3(0.8, 0, -0.6), max: vec3(2.0, 1.2, 0.6) },
    // Quad facing +Z (toward a camera on the +Z side).
    { kind: 'quad', center: vec3(0, 1.5, -2), rotation: quatIdentity(), halfX: 1.5, halfY: 1 },
    // Disc facing −X.
    {
      kind: 'disc',
      center: vec3(3, 1, 0),
      rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(-1, 0, 0)),
      radius: 0.6,
    },
    // Vertical capsule.
    { kind: 'capsule', a: vec3(-3, 0.5, -1), b: vec3(-3, 2, -1), radius: 0.4 },
  ],
}

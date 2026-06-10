/**
 * Level 1 — the playable demo chamber (REQUIREMENTS §7/§8).
 *
 * Floor + 3 walls (back wall mirror-finish), emitter on the left wall,
 * receiver disc on the right wall behind a blocking pillar, two rotatable
 * mirror panels on pedestals + one fixed decorative mirror, decorative
 * metallic spheres/capsule. Solution needs 2 bounces (M1 → M2 → receiver);
 * initial mirror angles stage a visible miss.
 */
import { quatFromAxisAngle, quatFromUnitVectors, quatIdentity } from '../math/quat'
import { normalize, sub, vec3, type Vec3 } from '../math/vec3'
import {
  FLAG_EMITTER,
  FLAG_MIRROR,
  FLAG_PICKABLE,
  FLAG_RECEIVER,
} from '../scene/Entity'
import { isVisuallyMirror, makeMaterial } from '../scene/Material'
import { Scene } from '../scene/Scene'

export interface LevelData {
  name: string
  camera: { azimuth: number; elevation: number; dist: number; target: Vec3; fovY: number }
  scene: Scene
  emitter: { entityId: number; origin: Vec3; dir: Vec3 }
  receiver: { entityId: number }
  mirrors: { entityId: number; initialYaw: number; solutionYaw: number }[]
  maxBounces: number
  beamMaterialIdx: number
}

/**
 * Yaw (rotation about +Y) of a vertical mirror that reflects unit `incoming`
 * into unit `outgoing` (both horizontal): the mirror normal is the
 * normalized difference R − D, and yaw 0 means normal +Z.
 */
export function yawForReflection(incoming: Vec3, outgoing: Vec3): number {
  const n = normalize(sub(outgoing, incoming))
  return Math.atan2(n.x, n.z)
}

// Geometry anchors (shared by tests).
export const EMITTER_ORIGIN = vec3(-5.4, 1.6, 0.5)
export const EMITTER_DIR = vec3(1, 0, 0)
export const MIRROR1_POS = vec3(0, 1.6, 0.5)
export const MIRROR2_POS = vec3(3.5, 1.6, 3.0)
export const RECEIVER_POS = vec3(5.95, 1.6, -2.5)

export function buildLevel1(): LevelData {
  const scene = new Scene()

  const matFloor = scene.addMaterial(makeMaterial({ albedo: vec3(0.5, 0.5, 0.52) }))
  const matWarmWall = scene.addMaterial(makeMaterial({ albedo: vec3(0.62, 0.42, 0.32) }))
  const matCoolWall = scene.addMaterial(makeMaterial({ albedo: vec3(0.36, 0.44, 0.58) }))
  const matMirrorWall = scene.addMaterial(
    makeMaterial({ albedo: vec3(0.88, 0.9, 0.93), roughness: 0.04, metallic: 1 }),
  )
  const matPedestal = scene.addMaterial(makeMaterial({ albedo: vec3(0.35, 0.35, 0.38) }))
  const matMirrorPanel = scene.addMaterial(
    makeMaterial({ albedo: vec3(0.92, 0.93, 0.95), roughness: 0.02, metallic: 1 }),
  )
  const matEmitter = scene.addMaterial(
    makeMaterial({ albedo: vec3(0.08, 0.08, 0.09), emissive: vec3(1, 0.6, 0.3), emissiveStrength: 3 }),
  )
  const matReceiver = scene.addMaterial(makeMaterial({ albedo: vec3(0.05, 0.06, 0.07) }))
  const matRing = scene.addMaterial(makeMaterial({ albedo: vec3(0.02, 0.02, 0.025) }))
  const matChrome = scene.addMaterial(
    makeMaterial({ albedo: vec3(0.95, 0.95, 0.96), roughness: 0, metallic: 1 }),
  )
  const matGold = scene.addMaterial(
    makeMaterial({ albedo: vec3(1.0, 0.75, 0.35), roughness: 0.08, metallic: 1 }),
  )
  const matTealMetal = scene.addMaterial(
    makeMaterial({ albedo: vec3(0.4, 0.75, 0.7), roughness: 0.1, metallic: 1 }),
  )
  const matKeyLight = scene.addMaterial(
    makeMaterial({ albedo: vec3(0.1, 0.1, 0.1), emissive: vec3(1, 0.96, 0.9), emissiveStrength: 45 }),
  )
  const matBeam = scene.addMaterial(
    makeMaterial({ albedo: vec3(0.1, 0.1, 0.1), emissive: vec3(1.0, 0.32, 0.16), emissiveStrength: 14 }),
  )

  // --- Room shell -------------------------------------------------------------
  scene.add({
    transform: { position: vec3(0, 0, 0), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'plane', normal: vec3(0, 1, 0), d: 0 },
    materialIdx: matFloor,
  })
  // Back wall — THE mirror wall (z = −5, facing +Z).
  scene.add({
    transform: { position: vec3(0, 2.5, -5), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'quad', halfX: 6, halfY: 2.5 },
    materialIdx: matMirrorWall,
    flags: FLAG_MIRROR,
  })
  // Left wall (x = −6, facing +X).
  scene.add({
    transform: {
      position: vec3(-6, 2.5, 0),
      rotation: quatFromAxisAngle(vec3(0, 1, 0), Math.PI / 2),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'quad', halfX: 5, halfY: 2.5 },
    materialIdx: matWarmWall,
  })
  // Right wall (x = +6, facing −X).
  scene.add({
    transform: {
      position: vec3(6, 2.5, 0),
      rotation: quatFromAxisAngle(vec3(0, 1, 0), -Math.PI / 2),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'quad', halfX: 5, halfY: 2.5 },
    materialIdx: matCoolWall,
  })

  // --- Gameplay entities --------------------------------------------------------
  // Emitter housing on the left wall; the beam exits its +X face.
  const emitterEntity = scene.add({
    transform: { position: vec3(-5.7, 1.6, 0.5), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'box', halfExtents: vec3(0.25, 0.25, 0.25) },
    materialIdx: matEmitter,
    flags: FLAG_EMITTER,
  })

  // Receiver ring: a slightly larger near-black disc just behind the
  // receiver — the §7 "dark ringed disc" read (F10 polish).
  scene.add({
    transform: {
      position: vec3(RECEIVER_POS.x + 0.02, RECEIVER_POS.y, RECEIVER_POS.z),
      rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(-1, 0, 0)),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'disc', radius: 0.78 },
    materialIdx: matRing,
  })

  // Receiver: dark disc on the right wall, facing −X, behind the pillar.
  const receiverEntity = scene.add({
    transform: {
      position: RECEIVER_POS,
      rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(-1, 0, 0)),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'disc', radius: 0.55 },
    materialIdx: matReceiver,
    flags: FLAG_RECEIVER,
  })

  // Blocking pillar: forces the 2-bounce solution (blocks M1 → receiver).
  scene.add({
    transform: { position: vec3(2.5, 1.25, -0.7), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'box', halfExtents: vec3(0.35, 1.25, 0.35) },
    materialIdx: matPedestal,
  })

  // Solution path: emitter → M1 → M2 → receiver (all at beam height 1.6).
  const dirToM2 = normalize(sub(MIRROR2_POS, MIRROR1_POS))
  const dirToReceiver = normalize(sub(RECEIVER_POS, MIRROR2_POS))
  const solutionYaw1 = yawForReflection(EMITTER_DIR, dirToM2)
  const solutionYaw2 = yawForReflection(dirToM2, dirToReceiver)
  const initialYaw1 = solutionYaw1 + 0.35
  const initialYaw2 = solutionYaw2 - 0.3

  // Rotatable mirror panels on pedestals.
  const mirror1 = scene.add({
    transform: {
      position: MIRROR1_POS,
      rotation: quatFromAxisAngle(vec3(0, 1, 0), initialYaw1),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'quad', halfX: 0.7, halfY: 0.5 },
    materialIdx: matMirrorPanel,
    flags: FLAG_MIRROR | FLAG_PICKABLE,
  })
  scene.add({
    transform: { position: vec3(0, 0.525, 0.5), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'box', halfExtents: vec3(0.18, 0.525, 0.18) },
    materialIdx: matPedestal,
  })
  const mirror2 = scene.add({
    transform: {
      position: MIRROR2_POS,
      rotation: quatFromAxisAngle(vec3(0, 1, 0), initialYaw2),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'quad', halfX: 0.7, halfY: 0.5 },
    materialIdx: matMirrorPanel,
    flags: FLAG_MIRROR | FLAG_PICKABLE,
  })
  scene.add({
    transform: { position: vec3(3.5, 0.525, 3.0), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'box', halfExtents: vec3(0.18, 0.525, 0.18) },
    materialIdx: matPedestal,
  })

  // Fixed decorative mirror leaning on the left wall (MIRROR, not pickable).
  scene.add({
    transform: {
      position: vec3(-5.9, 1.5, -2.5),
      rotation: quatFromAxisAngle(vec3(0, 1, 0), Math.PI / 2 + 0.25),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'quad', halfX: 1.0, halfY: 1.2 },
    materialIdx: matMirrorPanel,
    flags: FLAG_MIRROR,
  })

  // --- Decor ---------------------------------------------------------------------
  scene.add({
    transform: { position: vec3(1.5, 0.7, 2.2), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'sphere', radius: 0.7 },
    materialIdx: matChrome,
  })
  scene.add({
    transform: { position: vec3(-2.5, 0.9, -3.8), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'capsule', halfHeight: 0.55, radius: 0.35 },
    materialIdx: matGold,
  })
  scene.add({
    transform: { position: vec3(4.8, 0.45, 1.2), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'sphere', radius: 0.45 },
    materialIdx: matTealMetal,
  })

  // Ceiling key light aimed at the room center.
  scene.add({
    transform: {
      position: vec3(0, 5.4, 2.0),
      rotation: quatFromUnitVectors(vec3(0, 0, 1), normalize(vec3(0, -4.4, -2.0))),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'quad', halfX: 1.4, halfY: 1.4 },
    materialIdx: matKeyLight,
  })

  // Author-error guard: every gameplay mirror (FLAG_MIRROR) must also LOOK
  // like a mirror, or the beam would bounce off a visually diffuse surface.
  for (const e of scene.entities) {
    if ((e.flags & FLAG_MIRROR) !== 0 && !isVisuallyMirror(scene.materials[e.materialIdx]!)) {
      throw new Error(
        `level1: entity ${e.id} is FLAG_MIRROR but its material is not a visual mirror`,
      )
    }
  }

  return {
    name: 'level-1',
    camera: { azimuth: 0.35, elevation: 0.4, dist: 13.5, target: vec3(0.3, 1.4, 0), fovY: Math.PI / 3 },
    scene,
    emitter: { entityId: emitterEntity.id, origin: EMITTER_ORIGIN, dir: EMITTER_DIR },
    receiver: { entityId: receiverEntity.id },
    mirrors: [
      { entityId: mirror1.id, initialYaw: initialYaw1, solutionYaw: solutionYaw1 },
      { entityId: mirror2.id, initialYaw: initialYaw2, solutionYaw: solutionYaw2 },
    ],
    maxBounces: 16,
    beamMaterialIdx: matBeam,
  }
}

/**
 * Feature 04 mock chamber: every primitive kind at once — floor + two walls,
 * a box pedestal, two spheres, one disc, one capsule. The all-primitives
 * e2e spec and the artifact gallery render this scene.
 */
import { quatFromAxisAngle, quatFromUnitVectors, quatIdentity } from '../math/quat'
import { vec3 } from '../math/vec3'
import { Scene } from '../scene/Scene'

export const DEV_CAMERA = {
  position: vec3(4.5, 4.0, 8.0),
  target: vec3(0, 1, 0),
  fovY: Math.PI / 3,
}

export function buildDevChamber(): Scene {
  const scene = new Scene()

  // Floor plane y = 0.
  scene.add({
    transform: { position: vec3(0, 0, 0), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'plane', normal: vec3(0, 1, 0), d: 0 },
  })

  // Back wall: quad at z = -4 facing +Z (toward the camera).
  scene.add({
    transform: { position: vec3(0, 2, -4), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'quad', halfX: 6, halfY: 2 },
  })

  // Left wall: quad at x = -4 facing +X (90° about Y).
  scene.add({
    transform: {
      position: vec3(-4, 2, 0),
      rotation: quatFromAxisAngle(vec3(0, 1, 0), Math.PI / 2),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'quad', halfX: 4, halfY: 2 },
  })

  // Box pedestal.
  scene.add({
    transform: { position: vec3(1.2, 0.6, -0.5), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'box', halfExtents: vec3(0.7, 0.6, 0.7) },
  })

  // Sphere resting on the pedestal.
  scene.add({
    transform: { position: vec3(1.2, 1.9, -0.5), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'sphere', radius: 0.7 },
  })

  // Second sphere on the floor.
  scene.add({
    transform: { position: vec3(-1.8, 0.9, 1.2), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'sphere', radius: 0.9 },
  })

  // Disc leaning against the back wall, facing the camera diagonally.
  scene.add({
    transform: {
      position: vec3(-2.2, 1.2, -3.2),
      rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(0.45, 0.25, 0.86)),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'disc', radius: 1.1 },
  })

  // Vertical capsule pillar.
  scene.add({
    transform: { position: vec3(3.2, 1.2, 1.8), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'capsule', halfHeight: 0.8, radius: 0.4 },
  })

  return scene
}

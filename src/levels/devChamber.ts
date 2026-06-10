/**
 * Dev mock chamber: every primitive kind at once — floor + two walls, a box
 * pedestal, two spheres, one disc, one capsule — plus, from Feature 06,
 * distinct materials and one strongly emissive panel as the room key light.
 */
import { quatFromAxisAngle, quatFromUnitVectors, quatIdentity } from '../math/quat'
import { normalize, vec3 } from '../math/vec3'
import { makeMaterial } from '../scene/Material'
import { Scene } from '../scene/Scene'

export const DEV_CAMERA = {
  position: vec3(4.5, 4.0, 8.0),
  target: vec3(0, 1, 0),
  fovY: Math.PI / 3,
}

export function buildDevChamber(): Scene {
  const scene = new Scene()

  const matFloor = scene.addMaterial(makeMaterial({ albedo: vec3(0.55, 0.55, 0.55) }))
  const matWarmWall = scene.addMaterial(makeMaterial({ albedo: vec3(0.7, 0.45, 0.35) }))
  // F07: the back wall is a metal mirror — mirror-in-mirror with the chrome
  // sphere from the default viewpoint.
  const matCoolWall = scene.addMaterial(
    makeMaterial({ albedo: vec3(0.85, 0.88, 0.92), roughness: 0.05, metallic: 1 }),
  )
  const matGreyBox = scene.addMaterial(makeMaterial({ albedo: vec3(0.5, 0.5, 0.5) }))
  const matRedSphere = scene.addMaterial(makeMaterial({ albedo: vec3(0.8, 0.25, 0.2) }))
  // F07: chrome sphere.
  const matTealSphere = scene.addMaterial(
    makeMaterial({ albedo: vec3(0.95, 0.96, 0.97), roughness: 0, metallic: 1 }),
  )
  const matPurpleDisc = scene.addMaterial(makeMaterial({ albedo: vec3(0.6, 0.3, 0.7) }))
  const matGoldCapsule = scene.addMaterial(makeMaterial({ albedo: vec3(0.9, 0.7, 0.3) }))
  const matKeyLight = scene.addMaterial(
    makeMaterial({
      albedo: vec3(0.1, 0.1, 0.1),
      emissive: vec3(1.0, 0.95, 0.85),
      emissiveStrength: 40,
    }),
  )

  // Floor plane y = 0.
  scene.add({
    transform: { position: vec3(0, 0, 0), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'plane', normal: vec3(0, 1, 0), d: 0 },
    materialIdx: matFloor,
  })

  // Back wall: quad at z = -4 facing +Z (toward the camera).
  scene.add({
    transform: { position: vec3(0, 2, -4), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'quad', halfX: 6, halfY: 2 },
    materialIdx: matCoolWall,
  })

  // Left wall: quad at x = -4 facing +X (90° about Y).
  scene.add({
    transform: {
      position: vec3(-4, 2, 0),
      rotation: quatFromAxisAngle(vec3(0, 1, 0), Math.PI / 2),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'quad', halfX: 4, halfY: 2 },
    materialIdx: matWarmWall,
  })

  // Box pedestal.
  scene.add({
    transform: { position: vec3(1.2, 0.6, -0.5), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'box', halfExtents: vec3(0.7, 0.6, 0.7) },
    materialIdx: matGreyBox,
  })

  // Sphere resting on the pedestal.
  scene.add({
    transform: { position: vec3(1.2, 1.9, -0.5), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'sphere', radius: 0.7 },
    materialIdx: matRedSphere,
  })

  // Second sphere on the floor.
  scene.add({
    transform: { position: vec3(-1.8, 0.9, 1.2), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'sphere', radius: 0.9 },
    materialIdx: matTealSphere,
  })

  // Disc leaning against the back wall, facing the camera diagonally.
  scene.add({
    transform: {
      position: vec3(-2.2, 1.2, -3.2),
      rotation: quatFromUnitVectors(vec3(0, 0, 1), vec3(0.45, 0.25, 0.86)),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'disc', radius: 1.1 },
    materialIdx: matPurpleDisc,
  })

  // Vertical capsule pillar.
  scene.add({
    transform: { position: vec3(3.2, 1.2, 1.8), rotation: quatIdentity(), scale: vec3(1, 1, 1) },
    shape: { kind: 'capsule', halfHeight: 0.8, radius: 0.4 },
    materialIdx: matGoldCapsule,
  })

  // Emissive key-light panel: up and to the right, aimed at the scene
  // center so shadows fall down-left in geometrically obvious directions.
  scene.add({
    transform: {
      position: vec3(3.0, 4.5, 2.5),
      rotation: quatFromUnitVectors(vec3(0, 0, 1), normalize(vec3(-3.0, -3.5, -2.5))),
      scale: vec3(1, 1, 1),
    },
    shape: { kind: 'quad', halfX: 1.2, halfY: 1.2 },
    materialIdx: matKeyLight,
  })

  return scene
}

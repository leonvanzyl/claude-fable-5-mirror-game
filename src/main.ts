/**
 * Boot, wiring, and RAF loop ownership.
 *
 * The hook is created BEFORE async boot so failure modes are observable from
 * tests. Feature 08: level1 is the default scene with the gameplay beam;
 * `?scene=dev` loads the dev chamber (engine test scenes keep their
 * controlled geometry).
 */
import { createHook, FrameTimer, type MirrorForgeDump } from './debug/hook'
import { ParityHarness } from './debug/parity'
import { beamDisplaySegments, simulateBeam, type BeamResult } from './game/BeamSimulator'
import { GpuContext } from './gpu/GpuContext'
import { InputManager } from './input/InputManager'
import { buildDevChamber, DEV_CAMERA } from './levels/devChamber'
import { buildLevel1, type LevelData } from './levels/level1'
import { quatFromAxisAngle } from './math/quat'
import { vec3 } from './math/vec3'
import { Renderer } from './render/Renderer'
import { OrbitCamera, orbitFromLookAt } from './scene/OrbitCamera'
import { showUnsupportedScreen } from './ui/UnsupportedScreen'

const hook = createHook()

const ORBIT_SENSITIVITY = 0.005 // radians per pixel
const WHEEL_ZOOM_RATE = 0.0015 // zoom factor per wheel-pixel

let rafId = 0
let disposeBoot: (() => void) | null = null

async function boot(): Promise<void> {
  const canvas = document.getElementById('canvas') as HTMLCanvasElement | null
  if (!canvas) {
    hook.errors.push('boot failed: #canvas element not found')
    return
  }

  // Scene selection: level1 (the game) by default; dev chamber for the
  // engine test suite.
  const useDevScene = new URLSearchParams(window.location.search).get('scene') === 'dev'
  let level: LevelData | null = null
  let scene
  let camera: OrbitCamera
  if (useDevScene) {
    scene = buildDevChamber()
    camera = orbitFromLookAt(DEV_CAMERA.position, DEV_CAMERA.target, DEV_CAMERA.fovY)
  } else {
    level = buildLevel1()
    scene = level.scene
    camera = new OrbitCamera(
      level.camera.azimuth,
      level.camera.elevation,
      level.camera.dist,
      level.camera.target,
      level.camera.fovY,
    )
  }

  let gpu: GpuContext
  let renderer: Renderer
  let parity: ParityHarness
  try {
    gpu = await GpuContext.init(canvas, hook.errors)
    renderer = await Renderer.create(gpu, scene, camera, hook.errors)
    parity = await ParityHarness.create(gpu.device, hook.errors)
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    hook.errors.push(reason)
    showUnsupportedScreen(reason)
    return
  }

  renderer.attachCanvas(canvas)

  // --- Gameplay beam (F08): re-simulated ONLY on scene mutation, never per
  // frame. Each re-sim updates the beam capsules and bumps sceneVersion
  // (forgetting the bump = ghost beams in accumulation).
  let beamResult: BeamResult | null = null
  const resimulateBeam = (): void => {
    if (!level) return
    beamResult = simulateBeam(
      { prims: scene.primitives(), flags: scene.entities.map((e) => e.flags) },
      level.emitter.origin,
      level.emitter.dir,
    )
    renderer.setBeam(beamDisplaySegments(beamResult), level.beamMaterialIdx)
    scene.bumpVersion()
  }
  resimulateBeam()

  const input = new InputManager(canvas, {
    onDrag: (dx, dy) => {
      camera.orbit(-dx * ORBIT_SENSITIVITY, dy * ORBIT_SENSITIVITY)
    },
    onWheel: (delta) => {
      camera.zoom(Math.exp(delta * WHEEL_ZOOM_RATE))
    },
  })
  input.attach()

  // Hook (REQUIREMENTS §5.7).
  hook.setRenderMode = (n: number) => {
    renderer.renderMode = n
  }
  hook.setRenderScale = (s: number) => {
    renderer.renderScale = s
  }
  hook.setAccumulationEnabled = (enabled: boolean) => {
    renderer.accumulator.enabled = enabled
  }
  hook.runParityCheck = () => parity.run()
  hook.setMirrorAngle = (id: number, radians: number) => {
    const entity = scene.get(id)
    if (!entity) return
    entity.transform.rotation = quatFromAxisAngle(vec3(0, 1, 0), radians)
    scene.bumpVersion()
    resimulateBeam()
  }
  hook.dump = (): MirrorForgeDump => ({
    camera: {
      azimuth: camera.azimuth,
      elevation: camera.elevation,
      dist: camera.distance,
    },
    primCount: renderer.sceneBuffer.primCount,
    materialCount: renderer.sceneBuffer.materialCount,
    beam: beamResult
      ? {
          segments: beamResult.segments.map(([a, b]) => [
            [a.x, a.y, a.z] as [number, number, number],
            [b.x, b.y, b.z] as [number, number, number],
          ]),
          hitReceiver: beamResult.hitReceiver,
        }
      : { segments: [], hitReceiver: false },
    puzzleState: 'none',
    selectedEntityId: -1,
    renderScale: renderer.renderScale,
    bounces: renderer.currentBounces,
    resolution: renderer.resolution,
  })

  disposeBoot = () => {
    input.dispose()
    renderer.dispose()
    gpu.device.destroy()
  }

  const timer = new FrameTimer()

  const frame = (now: number): void => {
    rafId = requestAnimationFrame(frame)

    const { fps, frameMs } = timer.tick(now)
    hook.fps = fps
    hook.frameMs = frameMs

    renderer.frame(now / 1000)
    hook.accumFrames = renderer.accumulator.accumFrames

    hook.frameCount++
    hook.ready = true
  }

  rafId = requestAnimationFrame(frame)
}

void boot()

// Vite HMR safety (F01 R10): re-executing this module must not spawn a second
// RAF loop. Cancel the old loop and release GPU/DOM resources before the new
// module instance boots (device.destroy() triggers device.lost with reason
// 'destroyed', which the funnel correctly treats as orderly teardown).
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    cancelAnimationFrame(rafId)
    disposeBoot?.()
  })
}

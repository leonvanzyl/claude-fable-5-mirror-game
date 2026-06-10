/**
 * Boot, wiring, and RAF loop ownership.
 *
 * The hook is created BEFORE async boot so failure modes are observable from
 * tests. Feature 05: orbit camera + input + renderer-owned resize/DPR.
 */
import { createHook, FrameTimer, type MirrorForgeDump } from './debug/hook'
import { ParityHarness } from './debug/parity'
import { GpuContext } from './gpu/GpuContext'
import { InputManager } from './input/InputManager'
import { buildDevChamber, DEV_CAMERA } from './levels/devChamber'
import { Renderer } from './render/Renderer'
import { orbitFromLookAt } from './scene/OrbitCamera'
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

  let gpu: GpuContext
  let renderer: Renderer
  let parity: ParityHarness
  const scene = buildDevChamber()
  const camera = orbitFromLookAt(DEV_CAMERA.position, DEV_CAMERA.target, DEV_CAMERA.fovY)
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

  const input = new InputManager(canvas, {
    onDrag: (dx, dy) => {
      // Dragging right orbits the camera left around the target (the scene
      // appears to follow the cursor); dragging up raises the eye.
      camera.orbit(-dx * ORBIT_SENSITIVITY, dy * ORBIT_SENSITIVITY)
    },
    onWheel: (delta) => {
      camera.zoom(Math.exp(delta * WHEEL_ZOOM_RATE))
    },
  })
  input.attach()

  // Hook v2/v3 (REQUIREMENTS §5.7).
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
  hook.dump = (): MirrorForgeDump => ({
    camera: {
      azimuth: camera.azimuth,
      elevation: camera.elevation,
      dist: camera.distance,
    },
    primCount: renderer.sceneBuffer.primCount,
    materialCount: renderer.sceneBuffer.materialCount,
    beam: { segments: [], hitReceiver: false },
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

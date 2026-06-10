/**
 * Boot, wiring, and RAF loop ownership.
 *
 * The hook is created BEFORE async boot so failure modes are observable from
 * tests. Feature 04: scene comes from the TS Scene registry through the
 * SceneBuffer; hook v2 adds dump()/setRenderMode()/runParityCheck().
 */
import { createHook, FrameTimer, type MirrorForgeDump } from './debug/hook'
import { ParityHarness } from './debug/parity'
import { GpuContext } from './gpu/GpuContext'
import { buildDevChamber, DEV_CAMERA } from './levels/devChamber'
import { length, sub } from './math/vec3'
import { Renderer } from './render/Renderer'
import { showUnsupportedScreen } from './ui/UnsupportedScreen'

const hook = createHook()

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
  try {
    gpu = await GpuContext.init(canvas, hook.errors)
    renderer = await Renderer.create(gpu, scene, DEV_CAMERA, hook.errors)
    parity = await ParityHarness.create(gpu.device, hook.errors)
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    hook.errors.push(reason)
    showUnsupportedScreen(reason)
    return
  }

  // Hook v2 (REQUIREMENTS §5.7).
  hook.setRenderMode = (n: number) => {
    renderer.renderMode = n
  }
  hook.runParityCheck = () => parity.run()
  hook.dump = (): MirrorForgeDump => {
    const offset = sub(renderer.camera.position, renderer.camera.target)
    const dist = length(offset)
    return {
      camera: {
        azimuth: Math.atan2(offset.x, offset.z),
        elevation: Math.asin(offset.y / dist),
        dist,
      },
      primCount: renderer.sceneBuffer.primCount,
      materialCount: 0,
      beam: { segments: [], hitReceiver: false },
      puzzleState: 'none',
      selectedEntityId: -1,
      renderScale: 1,
      bounces: 0,
      resolution: renderer.resolution,
    }
  }

  const resize = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    canvas.width = Math.max(1, Math.floor(canvas.clientWidth * dpr))
    canvas.height = Math.max(1, Math.floor(canvas.clientHeight * dpr))
  }
  resize()
  window.addEventListener('resize', resize)

  disposeBoot = () => {
    window.removeEventListener('resize', resize)
    renderer.dispose()
    gpu.device.destroy()
  }

  const timer = new FrameTimer()

  const frame = (now: number): void => {
    rafId = requestAnimationFrame(frame)

    const { fps, frameMs } = timer.tick(now)
    hook.fps = fps
    hook.frameMs = frameMs

    renderer.frame(canvas, now / 1000)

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

/**
 * Boot, wiring, and RAF loop ownership.
 *
 * The hook is created BEFORE async boot so failure modes are observable from
 * tests. Feature 03: the F01 hue-cycle clear is replaced by the real
 * compute-trace → blit pipeline (hardcoded scene, normals-as-RGB).
 */
import { createHook, FrameTimer } from './debug/hook'
import { GpuContext } from './gpu/GpuContext'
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
  try {
    gpu = await GpuContext.init(canvas, hook.errors)
    renderer = await Renderer.create(gpu, hook.errors)
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    hook.errors.push(reason)
    showUnsupportedScreen(reason)
    return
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

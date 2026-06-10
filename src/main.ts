/**
 * Boot, wiring, and RAF loop ownership (Feature 01).
 *
 * The hook is created BEFORE async boot so failure modes are observable from
 * tests. The render loop clears the canvas with a slowly hue-cycling color —
 * deliberately animated and never black, so "black = broken" stays
 * unambiguous for the whole project.
 */
import { createHook, FrameTimer } from './debug/hook'
import { GpuContext } from './gpu/GpuContext'
import { showUnsupportedScreen } from './ui/UnsupportedScreen'

const hook = createHook()

let rafId = 0
let disposeBoot: (() => void) | null = null

/** HSL → RGB, h/s/l in [0,1]. Local UI helper; src/math stays GPU/DOM-free. */
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const f = (t: number): number => {
    let x = t
    if (x < 0) x += 1
    if (x > 1) x -= 1
    if (x < 1 / 6) return p + (q - p) * 6 * x
    if (x < 1 / 2) return q
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6
    return p
  }
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)]
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('canvas') as HTMLCanvasElement | null
  if (!canvas) {
    hook.errors.push('boot failed: #canvas element not found')
    return
  }

  let gpu: GpuContext
  try {
    gpu = await GpuContext.init(canvas, hook.errors)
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
    gpu.device.destroy()
  }

  const timer = new FrameTimer()

  const frame = (now: number): void => {
    rafId = requestAnimationFrame(frame)

    const { fps, frameMs } = timer.tick(now)
    hook.fps = fps
    hook.frameMs = frameMs

    // Full hue cycle every ~10 s; saturation/lightness keep it well off black.
    const hue = (now / 10_000) % 1
    const [r, g, b] = hslToRgb(hue, 0.65, 0.5)

    const encoder = gpu.device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: gpu.context.getCurrentTexture().createView(),
          clearValue: { r, g, b, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    })
    pass.end()
    gpu.device.queue.submit([encoder.finish()])

    hook.frameCount++
    hook.ready = true
  }

  rafId = requestAnimationFrame(frame)
}

void boot()

// Vite HMR safety (R10): re-executing this module must not spawn a second
// RAF loop. Cancel the old loop and release GPU/DOM resources before the new
// module instance boots (device.destroy() triggers device.lost with reason
// 'destroyed', which the funnel correctly treats as orderly teardown).
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    cancelAnimationFrame(rafId)
    disposeBoot?.()
  })
}

/**
 * window.__mirrorforge — the verification spine (REQUIREMENTS §5.7).
 *
 * Created BEFORE async boot starts so e2e tests can poll it even when boot
 * fails. Fields appear progressively; v1 (Feature 01) carries:
 * ready, frameCount, fps, frameMs, errors[].
 */
export interface MirrorForgeHook {
  ready: boolean
  frameCount: number
  fps: number
  frameMs: number
  errors: string[]
}

declare global {
  interface Window {
    __mirrorforge: MirrorForgeHook
  }
}

export function createHook(): MirrorForgeHook {
  const hook: MirrorForgeHook = {
    ready: false,
    frameCount: 0,
    fps: 0,
    frameMs: 0,
    errors: [],
  }
  window.__mirrorforge = hook
  return hook
}

/** Rolling fps/frameMs averages over the last ~30 frames. */
export class FrameTimer {
  private samples: number[] = []
  private last: number | null = null
  private static readonly WINDOW = 30

  /** Feed the RAF timestamp; returns rolling averages. */
  tick(now: number): { fps: number; frameMs: number } {
    if (this.last !== null) {
      const dt = now - this.last
      if (dt > 0) {
        this.samples.push(dt)
        if (this.samples.length > FrameTimer.WINDOW) this.samples.shift()
      }
    }
    this.last = now
    if (this.samples.length === 0) return { fps: 0, frameMs: 0 }
    const mean = this.samples.reduce((a, b) => a + b, 0) / this.samples.length
    return { fps: 1000 / mean, frameMs: mean }
  }
}

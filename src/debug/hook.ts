/**
 * window.__mirrorforge — the verification spine (REQUIREMENTS §5.7).
 *
 * Created BEFORE async boot starts so e2e tests can poll it even when boot
 * fails. Names/shapes are fixed by the contract; fields appear progressively:
 *   v1 (F01): ready, frameCount, fps, frameMs, errors, accumFrames
 *   v2 (F04): dump(), setRenderMode(), runParityCheck()
 */
export interface MirrorForgeDump {
  camera: { azimuth: number; elevation: number; dist: number }
  primCount: number
  materialCount: number
  beam: { segments: [number, number, number][][]; hitReceiver: boolean }
  puzzleState: string
  selectedEntityId: number
  renderScale: number
  bounces: number
  resolution: [number, number]
}

export interface MirrorForgeHook {
  ready: boolean
  frameCount: number
  fps: number
  frameMs: number
  accumFrames: number
  errors: string[]
  // v2 (Feature 04) — assigned during boot once the renderer exists.
  dump?: () => MirrorForgeDump
  setRenderMode?: (n: number) => void
  runParityCheck?: () => Promise<{ agreeRatio: number; maxTErr: number }>
  // v3 (Feature 07) — quality/determinism controls (presets in F10; the
  // accumulation switch keeps golden images deterministic).
  setRenderScale?: (s: number) => void
  setAccumulationEnabled?: (enabled: boolean) => void
  // v4 (Feature 08) — sets a mirror's yaw and re-simulates the beam.
  setMirrorAngle?: (id: number, radians: number) => void
  // v5 (Feature 09) — full level reset (mirrors, selection, puzzle state).
  resetPuzzle?: () => void
  // v6 (Feature 10) — dev-only pre-tonemap HDR readback (trace-target px).
  readPixels?: (x: number, y: number, w: number, h: number) => Promise<Float32Array>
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
    accumFrames: 0,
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

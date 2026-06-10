/**
 * Progressive-accumulation bookkeeping (Feature 07). Pure logic — the GPU
 * buffer lives in the Renderer; this class decides per frame whether to
 * dispatch, with what quality, and tracks the running-mean sample count.
 *
 * Idle detection = "no version bump for N ms", not "no input events".
 */

/** ms without a camera/scene/mode change before accumulation starts. */
export const IDLE_DELAY_MS = 150
/** Samples in the running mean before dispatching pauses entirely (§9). */
export const ACCUM_CAP = 256

export interface FrameQuality {
  /** false = fully idle and capped: zero GPU work this frame. */
  dispatch: boolean
  /** Samples already in the mean (0 = overwrite). */
  accumN: number
  /** RNG frame seed — frozen at 0 while moving (§3). */
  rngFrame: number
  maxBounces: number
  jitter: boolean
}

export class Accumulator {
  /** Golden-image determinism switch: false forces moving-quality frames. */
  enabled = true

  private accumFrames_ = 0
  private lastChangeMs = -Infinity
  private lastCameraVersion = -1
  private lastSceneVersion = -1
  private lastRenderMode = -1

  constructor(
    public bouncesMoving = 3,
    public bouncesIdle = 6,
  ) {}

  get accumFrames(): number {
    return this.accumFrames_
  }

  /** External invalidation (resize, renderScale change). */
  invalidate(nowMs: number): void {
    this.accumFrames_ = 0
    this.lastChangeMs = nowMs
  }

  beginFrame(
    cameraVersion: number,
    sceneVersion: number,
    renderMode: number,
    nowMs: number,
  ): FrameQuality {
    const changed =
      cameraVersion !== this.lastCameraVersion ||
      sceneVersion !== this.lastSceneVersion ||
      renderMode !== this.lastRenderMode
    if (changed) {
      this.lastCameraVersion = cameraVersion
      this.lastSceneVersion = sceneVersion
      this.lastRenderMode = renderMode
      this.invalidate(nowMs)
    }

    const idle = this.enabled && nowMs - this.lastChangeMs >= IDLE_DELAY_MS
    if (!idle) {
      this.accumFrames_ = 0
      return {
        dispatch: true,
        accumN: 0,
        rngFrame: 0, // frozen seed: stably aliased, never crawling
        maxBounces: this.bouncesMoving,
        jitter: false,
      }
    }

    if (this.accumFrames_ >= ACCUM_CAP) {
      // Converged: zero GPU work until something changes.
      return {
        dispatch: false,
        accumN: this.accumFrames_,
        rngFrame: this.accumFrames_,
        maxBounces: this.bouncesIdle,
        jitter: true,
      }
    }

    const quality: FrameQuality = {
      dispatch: true,
      accumN: this.accumFrames_,
      rngFrame: this.accumFrames_, // varies per accumulated frame (R3)
      maxBounces: this.bouncesIdle,
      jitter: true,
    }
    this.accumFrames_++
    return quality
  }
}

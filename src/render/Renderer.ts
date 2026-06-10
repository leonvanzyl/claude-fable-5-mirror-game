/**
 * Owns per-frame pass encoding (compute trace → blit), the size-dependent
 * GPU resources, and — from Feature 05 — THE resize path: one onResize
 * owns canvas sizing, storage-texture reallocation, and dependent bind-group
 * rebuilds. A bind group referencing a destroyed texture is impossible by
 * construction: both rebuild together, atomically, in one place.
 */
import type { GpuContext } from '../gpu/GpuContext'
import { BlitPipeline } from '../gpu/pipelines/BlitPipeline'
import { TracePipeline } from '../gpu/pipelines/TracePipeline'
import { FRAME_UNIFORM_SIZE, writeFrameUniform, type FrameState } from '../gpu/layout'
import { SceneBuffer } from '../gpu/SceneBuffer'
import type { Vec3 } from '../math/vec3'
import type { OrbitCamera } from '../scene/OrbitCamera'
import type { Scene } from '../scene/Scene'
import { Accumulator } from './Accumulator'

/** Effective resolution = canvas px × min(DPR, 1.5) × renderScale (§9). */
export const DPR_CAP = 1.5
const RESIZE_DEBOUNCE_MS = 100

/** Quality presets (REQUIREMENTS §9) — applied live, no shader recompile. */
export type PresetName = 'low' | 'medium' | 'high'
export const PRESETS: Record<
  PresetName,
  { renderScale: number; bouncesMoving: number; bouncesIdle: number }
> = {
  low: { renderScale: 0.5, bouncesMoving: 2, bouncesIdle: 4 },
  medium: { renderScale: 0.75, bouncesMoving: 3, bouncesIdle: 6 },
  high: { renderScale: 1.0, bouncesMoving: 4, bouncesIdle: 6 },
}

export class Renderer {
  private outputTexture: GPUTexture | null = null
  private accumBuffer: GPUBuffer | null = null
  private traceOutputBindGroup: GPUBindGroup | null = null
  private blitSrcBindGroup: GPUBindGroup | null = null
  private readonly frameScratch = new ArrayBuffer(FRAME_UNIFORM_SIZE)
  private readonly sceneBindGroup: GPUBindGroup

  /** Render mode (REQUIREMENTS §5.6); 0 = beauty, the default since F06. */
  renderMode = 0
  private renderScale_ = 0.75 // medium preset default (§9)
  /** Progressive-accumulation state machine (F07). */
  readonly accumulator = new Accumulator()
  private preset_: PresetName = 'medium'

  private canvas: HTMLCanvasElement | null = null
  private resizeObserver: ResizeObserver | null = null
  private resizeTimer: number | null = null
  /** Internal trace-target size (canvas px × renderScale). */
  private traceWidth = 0
  private traceHeight = 0

  /** Forward-wired for F07: called whenever size/scale invalidates history. */
  onInvalidate: (() => void) | null = null

  private constructor(
    private readonly gpu: GpuContext,
    private readonly trace: TracePipeline,
    private readonly blit: BlitPipeline,
    readonly sceneBuffer: SceneBuffer,
    private readonly scene: Scene,
    public camera: OrbitCamera,
  ) {
    this.sceneBindGroup = trace.createSceneBindGroup(
      gpu.device,
      sceneBuffer.buffer,
      sceneBuffer.materialBuffer,
      sceneBuffer.lightsBuffer,
    )
  }

  static async create(
    gpu: GpuContext,
    scene: Scene,
    camera: OrbitCamera,
    errors: string[],
  ): Promise<Renderer> {
    const trace = await TracePipeline.create(gpu.device, errors)
    const blit = await BlitPipeline.create(gpu.device, gpu.format, errors)
    const sceneBuffer = new SceneBuffer(gpu.device)
    return new Renderer(gpu, trace, blit, sceneBuffer, scene, camera)
  }

  get renderScale(): number {
    return this.renderScale_
  }

  set renderScale(value: number) {
    // Preset range is 0.5–1.0 (§9); allow a little headroom, no more.
    const clamped = Math.min(1, Math.max(0.25, value))
    if (clamped === this.renderScale_) return
    this.renderScale_ = clamped
    if (this.canvas) this.applySize(this.canvas.width, this.canvas.height)
  }

  /**
   * Take ownership of canvas sizing. Applies the initial size immediately;
   * subsequent ResizeObserver events are debounced ~100 ms.
   */
  attachCanvas(canvas: HTMLCanvasElement): void {
    this.canvas = canvas

    const initialDpr = Math.min(window.devicePixelRatio || 1, DPR_CAP)
    this.applyCanvasSize(
      Math.max(1, Math.round(canvas.clientWidth * initialDpr)),
      Math.max(1, Math.round(canvas.clientHeight * initialDpr)),
    )

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      let physW: number
      let physH: number
      const cssW = entry.contentBoxSize?.[0]?.inlineSize ?? canvas.clientWidth
      const cssH = entry.contentBoxSize?.[0]?.blockSize ?? canvas.clientHeight
      if (entry.devicePixelContentBoxSize && entry.devicePixelContentBoxSize.length > 0) {
        physW = entry.devicePixelContentBoxSize[0]!.inlineSize
        physH = entry.devicePixelContentBoxSize[0]!.blockSize
      } else {
        const dpr = window.devicePixelRatio || 1
        physW = Math.round(cssW * dpr)
        physH = Math.round(cssH * dpr)
      }
      // Cap the DPR contribution at 1.5 (§9).
      physW = Math.min(physW, Math.round(cssW * DPR_CAP))
      physH = Math.min(physH, Math.round(cssH * DPR_CAP))

      if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer)
      this.resizeTimer = window.setTimeout(() => {
        this.resizeTimer = null
        this.applyCanvasSize(Math.max(1, physW), Math.max(1, physH))
      }, RESIZE_DEBOUNCE_MS)
    })
    this.resizeObserver.observe(canvas)
  }

  /** THE single resize owner (R3). */
  private applyCanvasSize(physW: number, physH: number): void {
    if (!this.canvas) return
    if (this.canvas.width !== physW || this.canvas.height !== physH) {
      this.canvas.width = physW
      this.canvas.height = physH
    }
    this.applySize(physW, physH)
  }

  private applySize(physW: number, physH: number): void {
    const w = Math.max(1, Math.round(physW * this.renderScale_))
    const h = Math.max(1, Math.round(physH * this.renderScale_))
    if (this.outputTexture && this.traceWidth === w && this.traceHeight === h) return

    this.traceWidth = w
    this.traceHeight = h
    this.outputTexture?.destroy()
    this.outputTexture = this.gpu.device.createTexture({
      label: 'trace-output',
      size: { width: w, height: h },
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    })
    this.accumBuffer?.destroy()
    this.accumBuffer = this.gpu.device.createBuffer({
      label: 'accum-mean',
      size: w * h * 16, // array<vec4f>
      // COPY_SRC: readPixels() HDR readback (§5.7) copies from here.
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    })
    // Rebuild EVERY dependent bind group in the same breath — no frame can
    // observe a bind group referencing the destroyed texture/buffer.
    const view = this.outputTexture.createView()
    this.traceOutputBindGroup = this.trace.createOutputBindGroup(
      this.gpu.device,
      view,
      this.accumBuffer,
    )
    this.blitSrcBindGroup = this.blit.createSrcBindGroup(this.gpu.device, view)
    this.accumulator.invalidate(performance.now())
    this.onInvalidate?.()
  }

  frame(timeSeconds: number): void {
    if (!this.canvas || !this.outputTexture) return
    const w = this.traceWidth
    const h = this.traceHeight

    // Scene buffers: full rewrite only when sceneVersion changes (§5.1).
    this.sceneBuffer.sync({
      version: this.scene.version,
      records: () => {
        const prims = this.scene.primitives()
        return this.scene.entities.map((e, i) => ({
          prim: prims[i]!,
          materialIdx: e.materialIdx,
          flags: e.flags,
        }))
      },
      materials: () => this.scene.materials,
    })

    const quality = this.accumulator.beginFrame(
      this.camera.version,
      this.scene.version,
      this.renderMode,
      performance.now(),
    )
    if (!quality.dispatch) {
      // Converged and idle: zero GPU work; the canvas keeps the last frame.
      return
    }

    const state: FrameState = {
      camera: this.camera.basis(w / h),
      width: w,
      height: h,
      renderMode: this.renderMode,
      timeSeconds,
      primCount: this.sceneBuffer.primCount,
      beamCount: this.sceneBuffer.beamCount,
      rngFrame: quality.rngFrame,
      maxBounces: quality.maxBounces,
      accumN: quality.accumN,
      jitter: quality.jitter,
    }
    writeFrameUniform(this.frameScratch, state)
    this.gpu.device.queue.writeBuffer(this.trace.frameBuffer, 0, this.frameScratch)
    this.blit.writeParams(this.gpu.device, this.renderMode, quality.rngFrame)

    const encoder = this.gpu.device.createCommandEncoder({ label: 'frame' })
    this.trace.encode(encoder, this.sceneBindGroup, this.traceOutputBindGroup!, w, h)
    this.blit.encode(
      encoder,
      this.blitSrcBindGroup!,
      this.gpu.context.getCurrentTexture().createView(),
    )
    this.gpu.device.queue.submit([encoder.finish()])
  }

  get preset(): PresetName {
    return this.preset_
  }

  /** Apply a quality preset live: knobs first, then the reset (F10 R2). */
  applyPreset(name: PresetName): void {
    const p = PRESETS[name]
    this.preset_ = name
    this.accumulator.bouncesMoving = p.bouncesMoving
    this.accumulator.bouncesIdle = p.bouncesIdle
    this.renderScale = p.renderScale // triggers resize + invalidate
    this.accumulator.invalidate(performance.now())
  }

  /**
   * Dev-only pre-tonemap HDR readback (§5.7 readPixels): copies the
   * requested rect rows from the accumulation buffer (linear HDR vec4f).
   * Coordinates are in trace-target pixels.
   */
  async readPixels(x: number, y: number, w: number, h: number): Promise<Float32Array> {
    if (!this.accumBuffer) return new Float32Array(0)
    const tw = this.traceWidth
    const x0 = Math.max(0, Math.min(tw - 1, Math.floor(x)))
    const y0 = Math.max(0, Math.min(this.traceHeight - 1, Math.floor(y)))
    const rw = Math.max(1, Math.min(tw - x0, Math.floor(w)))
    const rh = Math.max(1, Math.min(this.traceHeight - y0, Math.floor(h)))

    // Copy whole rows (simplest correct thing for a dev tool), slice in JS.
    const rowBytes = tw * 16
    const staging = this.gpu.device.createBuffer({
      label: 'readpixels-staging',
      size: rh * rowBytes,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const encoder = this.gpu.device.createCommandEncoder({ label: 'readpixels' })
    encoder.copyBufferToBuffer(this.accumBuffer, y0 * rowBytes, staging, 0, rh * rowBytes)
    this.gpu.device.queue.submit([encoder.finish()])
    await staging.mapAsync(GPUMapMode.READ)
    const rows = new Float32Array(staging.getMappedRange().slice(0))
    staging.unmap()
    staging.destroy()

    const out = new Float32Array(rw * rh * 4)
    for (let row = 0; row < rh; row++) {
      const src = row * tw * 4 + x0 * 4
      out.set(rows.subarray(src, src + rw * 4), row * rw * 4)
    }
    return out
  }

  /**
   * Update the displayed beam capsules (reserved tail slots). The caller is
   * responsible for bumping sceneVersion so accumulation resets (R2 — a
   * forgotten bump means ghost beams).
   */
  setBeam(segments: readonly [Vec3, Vec3][], materialIdx: number): void {
    this.sceneBuffer.writeBeamSegments(segments, materialIdx)
  }

  /** Effective bounce budget reported by dump(). */
  get currentBounces(): number {
    return this.accumulator.accumFrames > 0
      ? this.accumulator.bouncesIdle
      : this.accumulator.bouncesMoving
  }

  get resolution(): [number, number] {
    return [this.traceWidth, this.traceHeight]
  }

  dispose(): void {
    this.resizeObserver?.disconnect()
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer)
    this.outputTexture?.destroy()
    this.outputTexture = null
    this.accumBuffer?.destroy()
    this.accumBuffer = null
    this.sceneBuffer.dispose()
  }
}

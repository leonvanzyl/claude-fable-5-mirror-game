/**
 * Owns per-frame pass encoding (compute trace → blit) and the size-dependent
 * GPU resources. Feature 03: fixed camera, hardcoded WGSL scene.
 */
import type { GpuContext } from '../gpu/GpuContext'
import { BlitPipeline } from '../gpu/pipelines/BlitPipeline'
import { TracePipeline } from '../gpu/pipelines/TracePipeline'
import { FRAME_UNIFORM_FLOATS, writeFrameUniform, type FrameState } from '../gpu/layout'
import { basisFromLookAt, F03_CAMERA } from '../scene/cameraBasis'

export class Renderer {
  private outputTexture: GPUTexture | null = null
  private traceOutputBindGroup: GPUBindGroup | null = null
  private blitSrcBindGroup: GPUBindGroup | null = null
  private frameScratch = new Float32Array(FRAME_UNIFORM_FLOATS)

  private constructor(
    private readonly gpu: GpuContext,
    private readonly trace: TracePipeline,
    private readonly blit: BlitPipeline,
  ) {}

  static async create(gpu: GpuContext, errors: string[]): Promise<Renderer> {
    const trace = await TracePipeline.create(gpu.device, errors)
    const blit = await BlitPipeline.create(gpu.device, gpu.format, errors)
    return new Renderer(gpu, trace, blit)
  }

  /** (Re)create size-dependent resources when the canvas size changes. */
  private ensureTargets(width: number, height: number): void {
    if (
      this.outputTexture &&
      this.outputTexture.width === width &&
      this.outputTexture.height === height
    ) {
      return
    }
    this.outputTexture?.destroy()
    this.outputTexture = this.gpu.device.createTexture({
      label: 'trace-output',
      size: { width, height },
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    })
    const view = this.outputTexture.createView()
    this.traceOutputBindGroup = this.trace.createOutputBindGroup(this.gpu.device, view)
    this.blitSrcBindGroup = this.blit.createSrcBindGroup(this.gpu.device, view)
  }

  frame(canvas: HTMLCanvasElement, timeSeconds: number): void {
    const width = canvas.width
    const height = canvas.height
    this.ensureTargets(width, height)

    const camera = basisFromLookAt(
      F03_CAMERA.position,
      F03_CAMERA.target,
      F03_CAMERA.fovY,
      width / height,
    )
    const state: FrameState = { camera, width, height, renderMode: 1, timeSeconds }
    writeFrameUniform(this.frameScratch, state)
    this.gpu.device.queue.writeBuffer(this.trace.frameBuffer, 0, this.frameScratch)

    const encoder = this.gpu.device.createCommandEncoder({ label: 'frame' })
    this.trace.encode(encoder, this.traceOutputBindGroup!, width, height)
    this.blit.encode(encoder, this.blitSrcBindGroup!, this.gpu.context.getCurrentTexture().createView())
    this.gpu.device.queue.submit([encoder.finish()])
  }

  dispose(): void {
    this.outputTexture?.destroy()
    this.outputTexture = null
  }
}

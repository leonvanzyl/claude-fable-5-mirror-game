/**
 * Owns per-frame pass encoding (compute trace → blit) and the size-dependent
 * GPU resources. Feature 04: primitives come from the Scene via SceneBuffer;
 * render modes switchable through the hook.
 */
import type { GpuContext } from '../gpu/GpuContext'
import { BlitPipeline } from '../gpu/pipelines/BlitPipeline'
import { TracePipeline } from '../gpu/pipelines/TracePipeline'
import { FRAME_UNIFORM_SIZE, writeFrameUniform, type FrameState } from '../gpu/layout'
import { SceneBuffer } from '../gpu/SceneBuffer'
import { basisFromLookAt } from '../scene/cameraBasis'
import type { Scene } from '../scene/Scene'
import type { Vec3 } from '../math/vec3'

export interface CameraConfig {
  position: Vec3
  target: Vec3
  fovY: number
}

export class Renderer {
  private outputTexture: GPUTexture | null = null
  private traceOutputBindGroup: GPUBindGroup | null = null
  private blitSrcBindGroup: GPUBindGroup | null = null
  private readonly frameScratch = new ArrayBuffer(FRAME_UNIFORM_SIZE)
  private readonly sceneBindGroup: GPUBindGroup

  /** Debug render mode (REQUIREMENTS §5.6); normals until lighting lands. */
  renderMode = 1
  private frameIndex = 0

  private constructor(
    private readonly gpu: GpuContext,
    private readonly trace: TracePipeline,
    private readonly blit: BlitPipeline,
    readonly sceneBuffer: SceneBuffer,
    private readonly scene: Scene,
    public camera: CameraConfig,
  ) {
    this.sceneBindGroup = trace.createSceneBindGroup(gpu.device, sceneBuffer.buffer)
  }

  static async create(
    gpu: GpuContext,
    scene: Scene,
    camera: CameraConfig,
    errors: string[],
  ): Promise<Renderer> {
    const trace = await TracePipeline.create(gpu.device, errors)
    const blit = await BlitPipeline.create(gpu.device, gpu.format, errors)
    const sceneBuffer = new SceneBuffer(gpu.device)
    return new Renderer(gpu, trace, blit, sceneBuffer, scene, camera)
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

    // Scene buffer: full rewrite only when sceneVersion changes (§5.1).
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
    })

    const camera = basisFromLookAt(
      this.camera.position,
      this.camera.target,
      this.camera.fovY,
      width / height,
    )
    const state: FrameState = {
      camera,
      width,
      height,
      renderMode: this.renderMode,
      timeSeconds,
      primCount: this.sceneBuffer.primCount,
      frameIndex: this.frameIndex++,
    }
    writeFrameUniform(this.frameScratch, state)
    this.gpu.device.queue.writeBuffer(this.trace.frameBuffer, 0, this.frameScratch)

    const encoder = this.gpu.device.createCommandEncoder({ label: 'frame' })
    this.trace.encode(encoder, this.sceneBindGroup, this.traceOutputBindGroup!, width, height)
    this.blit.encode(
      encoder,
      this.blitSrcBindGroup!,
      this.gpu.context.getCurrentTexture().createView(),
    )
    this.gpu.device.queue.submit([encoder.finish()])
  }

  get resolution(): [number, number] {
    return this.outputTexture
      ? [this.outputTexture.width, this.outputTexture.height]
      : [0, 0]
  }

  dispose(): void {
    this.outputTexture?.destroy()
    this.outputTexture = null
    this.sceneBuffer.dispose()
  }
}

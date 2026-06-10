/**
 * Fullscreen-triangle blit: trace output (rgba16float) → canvas (preferred
 * format). Mandatory pass — the canvas format is not storage-bindable.
 */
import blitWgsl from '../../shaders/blit.wgsl?raw'
import { composeShader, createShaderModuleChecked } from '../ShaderComposer'

export class BlitPipeline {
  private constructor(
    readonly pipeline: GPURenderPipeline,
    readonly srcLayout: GPUBindGroupLayout,
    readonly paramsBuffer: GPUBuffer,
  ) {}

  static async create(
    device: GPUDevice,
    canvasFormat: GPUTextureFormat,
    errors: string[],
  ): Promise<BlitPipeline> {
    const composed = composeShader('blit', [{ name: 'blit.wgsl', code: blitWgsl }])
    const module = await createShaderModuleChecked(device, composed, errors)

    device.pushErrorScope('validation')

    const srcLayout = device.createBindGroupLayout({
      label: 'blit-src-bgl',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.FRAGMENT,
          texture: { sampleType: 'unfilterable-float' },
        },
        {
          binding: 1,
          visibility: GPUShaderStage.FRAGMENT,
          buffer: { type: 'uniform' },
        },
      ],
    })

    const paramsBuffer = device.createBuffer({
      label: 'blit-params',
      size: 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })

    const pipeline = device.createRenderPipeline({
      label: 'blit-pipeline',
      layout: device.createPipelineLayout({
        label: 'blit-pl',
        bindGroupLayouts: [srcLayout],
      }),
      vertex: { module, entryPoint: 'vsMain' },
      fragment: {
        module,
        entryPoint: 'fsMain',
        targets: [{ format: canvasFormat }],
      },
      primitive: { topology: 'triangle-list' },
    })

    const validationError = await device.popErrorScope()
    if (validationError) {
      const msg = `blit pipeline validation: ${validationError.message}`
      errors.push(msg)
      throw new Error(msg)
    }

    return new BlitPipeline(pipeline, srcLayout, paramsBuffer)
  }

  /**
   * Write (renderMode, grainSeed, 0, 0) — beauty mode tonemaps + polish,
   * debug passes raw. grainSeed frozen at 0 keeps goldens deterministic.
   */
  writeParams(device: GPUDevice, renderMode: number, grainSeed = 0): void {
    device.queue.writeBuffer(
      this.paramsBuffer,
      0,
      new Float32Array([renderMode, grainSeed, 0, 0]),
    )
  }

  createSrcBindGroup(device: GPUDevice, view: GPUTextureView): GPUBindGroup {
    return device.createBindGroup({
      label: 'blit-src-bg',
      layout: this.srcLayout,
      entries: [
        { binding: 0, resource: view },
        { binding: 1, resource: { buffer: this.paramsBuffer } },
      ],
    })
  }

  encode(encoder: GPUCommandEncoder, srcBindGroup: GPUBindGroup, target: GPUTextureView): void {
    const pass = encoder.beginRenderPass({
      label: 'blit-pass',
      colorAttachments: [
        {
          view: target,
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    })
    pass.setPipeline(this.pipeline)
    pass.setBindGroup(0, srcBindGroup)
    pass.draw(3)
    pass.end()
  }
}

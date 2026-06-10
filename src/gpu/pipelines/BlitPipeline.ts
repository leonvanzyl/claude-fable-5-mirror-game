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
      ],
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

    return new BlitPipeline(pipeline, srcLayout)
  }

  createSrcBindGroup(device: GPUDevice, view: GPUTextureView): GPUBindGroup {
    return device.createBindGroup({
      label: 'blit-src-bg',
      layout: this.srcLayout,
      entries: [{ binding: 0, resource: view }],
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

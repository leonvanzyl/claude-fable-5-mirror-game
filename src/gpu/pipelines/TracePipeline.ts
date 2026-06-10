/**
 * Compute trace pass. Bind group plan is LOCKED (REQUIREMENTS §5.5):
 *   group 0 = frame/camera uniforms
 *   group 1 = scene + materials + lights (empty until Feature 04)
 *   group 2 = output targets (storage texture; accumulation buffer in F07)
 * Workgroup size 8×8 = 64 invocations (under every baseline limit).
 */
import commonWgsl from '../../shaders/common.wgsl?raw'
import traceWgsl from '../../shaders/trace.wgsl?raw'
import { composeShader, createShaderModuleChecked } from '../ShaderComposer'
import { FRAME_UNIFORM_SIZE } from '../layout'

export const WORKGROUP_SIZE = 8

export class TracePipeline {
  private constructor(
    readonly pipeline: GPUComputePipeline,
    readonly frameLayout: GPUBindGroupLayout,
    readonly sceneLayout: GPUBindGroupLayout,
    readonly outputLayout: GPUBindGroupLayout,
    readonly frameBuffer: GPUBuffer,
    readonly frameBindGroup: GPUBindGroup,
  ) {}

  static async create(device: GPUDevice, errors: string[]): Promise<TracePipeline> {
    const composed = composeShader('trace', [
      { name: 'common.wgsl', code: commonWgsl },
      { name: 'trace.wgsl', code: traceWgsl },
    ])
    const module = await createShaderModuleChecked(device, composed, errors)

    device.pushErrorScope('validation')

    const frameLayout = device.createBindGroupLayout({
      label: 'trace-frame-bgl',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'uniform' },
        },
      ],
    })
    const sceneLayout = device.createBindGroupLayout({
      label: 'trace-scene-bgl',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'read-only-storage' },
        },
        {
          binding: 1,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'read-only-storage' },
        },
        {
          binding: 2,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'uniform' },
        },
      ],
    })
    const outputLayout = device.createBindGroupLayout({
      label: 'trace-output-bgl',
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.COMPUTE,
          storageTexture: { access: 'write-only', format: 'rgba16float' },
        },
        {
          // Accumulation mean — a storage BUFFER, never a read_write storage
          // texture (rgba16float forbids it in core WebGPU, §3).
          binding: 1,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'storage' },
        },
      ],
    })

    const pipeline = device.createComputePipeline({
      label: 'trace-pipeline',
      layout: device.createPipelineLayout({
        label: 'trace-pl',
        bindGroupLayouts: [frameLayout, sceneLayout, outputLayout],
      }),
      compute: { module, entryPoint: 'main' },
    })

    const frameBuffer = device.createBuffer({
      label: 'frame-uniform',
      size: FRAME_UNIFORM_SIZE,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    const frameBindGroup = device.createBindGroup({
      label: 'trace-frame-bg',
      layout: frameLayout,
      entries: [{ binding: 0, resource: { buffer: frameBuffer } }],
    })

    const validationError = await device.popErrorScope()
    if (validationError) {
      const msg = `trace pipeline validation: ${validationError.message}`
      errors.push(msg)
      throw new Error(msg)
    }

    return new TracePipeline(pipeline, frameLayout, sceneLayout, outputLayout, frameBuffer, frameBindGroup)
  }

  /** Bind group for the scene buffers (created once — all fixed size). */
  createSceneBindGroup(
    device: GPUDevice,
    prims: GPUBuffer,
    materials: GPUBuffer,
    lights: GPUBuffer,
  ): GPUBindGroup {
    return device.createBindGroup({
      label: 'trace-scene-bg',
      layout: this.sceneLayout,
      entries: [
        { binding: 0, resource: { buffer: prims } },
        { binding: 1, resource: { buffer: materials } },
        { binding: 2, resource: { buffer: lights } },
      ],
    })
  }

  /** Bind group for (re)created output targets — rebuilt on resize. */
  createOutputBindGroup(
    device: GPUDevice,
    view: GPUTextureView,
    accumBuffer: GPUBuffer,
  ): GPUBindGroup {
    return device.createBindGroup({
      label: 'trace-output-bg',
      layout: this.outputLayout,
      entries: [
        { binding: 0, resource: view },
        { binding: 1, resource: { buffer: accumBuffer } },
      ],
    })
  }

  encode(
    encoder: GPUCommandEncoder,
    sceneBindGroup: GPUBindGroup,
    outputBindGroup: GPUBindGroup,
    width: number,
    height: number,
  ): void {
    const pass = encoder.beginComputePass({ label: 'trace-pass' })
    pass.setPipeline(this.pipeline)
    pass.setBindGroup(0, this.frameBindGroup)
    pass.setBindGroup(1, sceneBindGroup)
    pass.setBindGroup(2, outputBindGroup)
    pass.dispatchWorkgroups(
      Math.ceil(width / WORKGROUP_SIZE),
      Math.ceil(height / WORKGROUP_SIZE),
    )
    pass.end()
  }
}

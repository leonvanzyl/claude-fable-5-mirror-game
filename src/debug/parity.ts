/**
 * GPU↔CPU parity harness (Feature 04) — the project's permanent drift gate
 * for the pairing rule (REQUIREMENTS §5.4, risk #2/#10).
 *
 * A dedicated compute dispatch renders (primId, t) per pixel at 64×64 into a
 * storage buffer → MAP_READ staging → compare against the CPU tracer over
 * identical camera rays on the fixtures.miniChamber scene (all six primitive
 * kinds). Dev/test only — production frames never stall on this.
 */
import { nearestHit } from '../core/intersect'
import commonWgsl from '../shaders/common.wgsl?raw'
import parityWgsl from '../shaders/parity.wgsl?raw'
import { composeShader, createShaderModuleChecked } from '../gpu/ShaderComposer'
import { FRAME_UNIFORM_SIZE, writeFrameUniform } from '../gpu/layout'
import { SceneBuffer } from '../gpu/SceneBuffer'
import { WORKGROUP_SIZE } from '../gpu/pipelines/TracePipeline'
import { miniChamber } from '../levels/fixtures'
import { vec3 } from '../math/vec3'
import { basisFromLookAt, primaryRay } from '../scene/cameraBasis'

export const PARITY_DIM = 64
export const PARITY_CAMERA = {
  position: vec3(2.5, 3.0, 6.0),
  target: vec3(0, 1, -0.5),
  fovY: Math.PI / 3,
}

/** Relative t tolerance (CPU f64 vs GPU f32 — never exact, §5.3). */
export const PARITY_T_TOL = 1e-3

export interface ParityResult {
  agreeRatio: number
  maxTErr: number
}

export class ParityHarness {
  private constructor(
    private readonly device: GPUDevice,
    private readonly pipeline: GPUComputePipeline,
    private readonly frameBuffer: GPUBuffer,
    private readonly sceneBuffer: SceneBuffer,
    private readonly outBuffer: GPUBuffer,
    private readonly stagingBuffer: GPUBuffer,
    private readonly bindGroups: [GPUBindGroup, GPUBindGroup, GPUBindGroup],
  ) {}

  static async create(device: GPUDevice, errors: string[]): Promise<ParityHarness> {
    const composed = composeShader('parity', [
      { name: 'common.wgsl', code: commonWgsl },
      { name: 'parity.wgsl', code: parityWgsl },
    ])
    const module = await createShaderModuleChecked(device, composed, errors)

    device.pushErrorScope('validation')

    const frameLayout = device.createBindGroupLayout({
      label: 'parity-frame-bgl',
      entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } }],
    })
    const sceneLayout = device.createBindGroupLayout({
      label: 'parity-scene-bgl',
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      ],
    })
    const outLayout = device.createBindGroupLayout({
      label: 'parity-out-bgl',
      entries: [{ binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }],
    })

    const pipeline = device.createComputePipeline({
      label: 'parity-pipeline',
      layout: device.createPipelineLayout({
        label: 'parity-pl',
        bindGroupLayouts: [frameLayout, sceneLayout, outLayout],
      }),
      compute: { module, entryPoint: 'parityMain' },
    })

    const frameBuffer = device.createBuffer({
      label: 'parity-frame-uniform',
      size: FRAME_UNIFORM_SIZE,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    const sceneBuffer = new SceneBuffer(device)
    sceneBuffer.uploadPrimitives(miniChamber.prims)

    const outSize = PARITY_DIM * PARITY_DIM * 2 * 4 // vec2f per pixel
    const outBuffer = device.createBuffer({
      label: 'parity-out',
      size: outSize,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    })
    const stagingBuffer = device.createBuffer({
      label: 'parity-staging',
      size: outSize,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })

    const bindGroups: [GPUBindGroup, GPUBindGroup, GPUBindGroup] = [
      device.createBindGroup({
        label: 'parity-frame-bg',
        layout: frameLayout,
        entries: [{ binding: 0, resource: { buffer: frameBuffer } }],
      }),
      device.createBindGroup({
        label: 'parity-scene-bg',
        layout: sceneLayout,
        entries: [{ binding: 0, resource: { buffer: sceneBuffer.buffer } }],
      }),
      device.createBindGroup({
        label: 'parity-out-bg',
        layout: outLayout,
        entries: [{ binding: 0, resource: { buffer: outBuffer } }],
      }),
    ]

    const validationError = await device.popErrorScope()
    if (validationError) {
      const msg = `parity pipeline validation: ${validationError.message}`
      errors.push(msg)
      throw new Error(msg)
    }

    return new ParityHarness(
      device,
      pipeline,
      frameBuffer,
      sceneBuffer,
      outBuffer,
      stagingBuffer,
      bindGroups,
    )
  }

  private running: Promise<ParityResult> | null = null

  /** Serialized: concurrent calls share one in-flight check (the staging
   *  buffer cannot be mapped twice). */
  run(): Promise<ParityResult> {
    if (this.running) return this.running
    this.running = this.runInner().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async runInner(): Promise<ParityResult> {
    const camera = basisFromLookAt(
      PARITY_CAMERA.position,
      PARITY_CAMERA.target,
      PARITY_CAMERA.fovY,
      1,
    )
    const frameBytes = new ArrayBuffer(FRAME_UNIFORM_SIZE)
    writeFrameUniform(frameBytes, {
      camera,
      width: PARITY_DIM,
      height: PARITY_DIM,
      renderMode: 1,
      timeSeconds: 0,
      primCount: miniChamber.prims.length,
      beamCount: 0,
      rngFrame: 0,
      maxBounces: 0,
      accumN: 0,
      jitter: false,
    })
    this.device.queue.writeBuffer(this.frameBuffer, 0, frameBytes)

    const encoder = this.device.createCommandEncoder({ label: 'parity' })
    const pass = encoder.beginComputePass({ label: 'parity-pass' })
    pass.setPipeline(this.pipeline)
    pass.setBindGroup(0, this.bindGroups[0])
    pass.setBindGroup(1, this.bindGroups[1])
    pass.setBindGroup(2, this.bindGroups[2])
    const groups = Math.ceil(PARITY_DIM / WORKGROUP_SIZE)
    pass.dispatchWorkgroups(groups, groups)
    pass.end()
    encoder.copyBufferToBuffer(this.outBuffer, 0, this.stagingBuffer, 0, this.stagingBuffer.size)
    this.device.queue.submit([encoder.finish()])

    await this.stagingBuffer.mapAsync(GPUMapMode.READ)
    const gpu = new Float32Array(this.stagingBuffer.getMappedRange().slice(0))
    this.stagingBuffer.unmap()

    // CPU pass over identical rays.
    let agree = 0
    let maxTErr = 0
    const total = PARITY_DIM * PARITY_DIM
    for (let py = 0; py < PARITY_DIM; py++) {
      for (let px = 0; px < PARITY_DIM; px++) {
        const i = py * PARITY_DIM + px
        const gpuPrimId = gpu[i * 2]!
        const gpuT = gpu[i * 2 + 1]!
        const ray = primaryRay(camera, px, py, PARITY_DIM, PARITY_DIM)
        const cpuHit = nearestHit(ray, miniChamber.prims)

        if (!cpuHit && gpuPrimId < 0) {
          agree++
          continue
        }
        if (cpuHit && gpuPrimId >= 0 && Math.round(gpuPrimId) === cpuHit.primIndex) {
          agree++
          const rel = Math.abs(gpuT - cpuHit.t) / Math.max(Math.abs(cpuHit.t), 1e-6)
          if (rel > maxTErr) maxTErr = rel
        }
        // primId mismatch (silhouette ties) → not agreed, excused by the
        // ≥99% threshold.
      }
    }
    return { agreeRatio: agree / total, maxTErr }
  }
}

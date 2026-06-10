/**
 * WebGPU acquisition with every failure path surfaced (REQUIREMENTS §5.8).
 *
 * Failure modes handled (Feature 01 R2):
 *  - navigator.gpu missing
 *  - requestAdapter() resolves null
 *  - adapter OK but requestDevice() rejects
 *  - device.lost after boot
 *  - uncapturederror after boot
 *
 * All post-boot failures funnel into the errors array passed to init()
 * (which is __mirrorforge.errors), so "black screen, no exception"
 * becomes a red test instead.
 */
export class GpuContext {
  private constructor(
    readonly device: GPUDevice,
    readonly context: GPUCanvasContext,
    readonly format: GPUTextureFormat,
  ) {}

  static async init(canvas: HTMLCanvasElement, errors: string[]): Promise<GpuContext> {
    if (!navigator.gpu) {
      throw new Error(
        'WebGPU unavailable: navigator.gpu is undefined — this browser does not support WebGPU or it is disabled',
      )
    }

    const adapter = await navigator.gpu.requestAdapter()
    if (!adapter) {
      throw new Error(
        'WebGPU unavailable: requestAdapter() returned null — no compatible GPU adapter found',
      )
    }

    let device: GPUDevice
    try {
      device = await adapter.requestDevice()
    } catch (e) {
      throw new Error(
        `WebGPU unavailable: requestDevice() rejected — ${e instanceof Error ? e.message : String(e)}`,
      )
    }

    device.addEventListener('uncapturederror', (ev) => {
      errors.push(`uncapturederror: ${(ev as GPUUncapturedErrorEvent).error.message}`)
    })
    void device.lost.then((info) => {
      // 'destroyed' is an orderly teardown (e.g. HMR dispose), not a failure.
      if (info.reason !== 'destroyed') {
        errors.push(`device lost (${info.reason}): ${info.message}`)
      }
    })

    const context = canvas.getContext('webgpu')
    if (!context) {
      throw new Error('WebGPU unavailable: canvas.getContext("webgpu") returned null')
    }

    const format = navigator.gpu.getPreferredCanvasFormat()
    context.configure({ device, format, alphaMode: 'opaque' })

    return new GpuContext(device, context, format)
  }
}

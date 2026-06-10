/**
 * Serializes primitives + materials into GPU storage buffers using ONLY
 * layout.ts constants, and derives the light list (emissive prims). Full
 * rewrite only when the scene version changes; primCount kept exact
 * (robust-buffer-access clamps OOB reads silently — an inflated count would
 * hide bugs). No staging rings (REQUIREMENTS §5.1).
 */
import type { Primitive } from '../core/intersect'
import type { Material } from '../scene/Material'
import {
  LIGHTS_UNIFORM_SIZE,
  MATERIAL_BUDGET,
  MATERIAL_BUFFER_SIZE,
  MAX_LIGHTS,
  PRIM_BUDGET,
  SCENE_BUFFER_SIZE,
  writeLightsUniform,
  writeMaterialRecord,
  writePrimRecord,
  type PrimRecordInput,
} from './layout'

export interface ScenePrimSource {
  /** Monotonic version counter; upload happens only when it changes. */
  version: number
  records(): PrimRecordInput[]
  materials(): readonly Material[]
}

export class SceneBuffer {
  readonly buffer: GPUBuffer
  readonly materialBuffer: GPUBuffer
  readonly lightsBuffer: GPUBuffer
  private uploadedVersion = -1
  private primCount_ = 0
  private materialCount_ = 0
  private lightCount_ = 0
  private readonly scratch = new ArrayBuffer(SCENE_BUFFER_SIZE)
  private readonly materialScratch = new ArrayBuffer(MATERIAL_BUFFER_SIZE)
  private readonly lightsScratch = new ArrayBuffer(LIGHTS_UNIFORM_SIZE)

  constructor(private readonly device: GPUDevice) {
    this.buffer = device.createBuffer({
      label: 'scene-prims',
      size: SCENE_BUFFER_SIZE,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    })
    this.materialBuffer = device.createBuffer({
      label: 'scene-materials',
      size: MATERIAL_BUFFER_SIZE,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    })
    this.lightsBuffer = device.createBuffer({
      label: 'scene-lights',
      size: LIGHTS_UNIFORM_SIZE,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
  }

  get primCount(): number {
    return this.primCount_
  }

  get materialCount(): number {
    return this.materialCount_
  }

  get lightCount(): number {
    return this.lightCount_
  }

  /** Upload if the source version changed. Returns true when re-uploaded. */
  sync(source: ScenePrimSource): boolean {
    if (source.version === this.uploadedVersion) return false
    const records = source.records()
    const materials = source.materials()
    if (records.length > PRIM_BUDGET) {
      throw new Error(`scene exceeds the primitive budget: ${records.length} > ${PRIM_BUDGET}`)
    }
    if (materials.length > MATERIAL_BUDGET) {
      throw new Error(
        `scene exceeds the material budget: ${materials.length} > ${MATERIAL_BUDGET}`,
      )
    }

    for (let i = 0; i < records.length; i++) {
      writePrimRecord(this.scratch, i, records[i]!)
    }
    for (let i = 0; i < materials.length; i++) {
      writeMaterialRecord(this.materialScratch, i, materials[i]!)
    }

    // Lights ARE emissive prims (F06 R2) — derive their indices.
    const lightIndices: number[] = []
    for (let i = 0; i < records.length; i++) {
      const mat = materials[records[i]!.materialIdx]
      if (mat && mat.emissiveStrength > 0) lightIndices.push(i)
      if (lightIndices.length >= MAX_LIGHTS) break
    }
    writeLightsUniform(this.lightsScratch, lightIndices)

    this.device.queue.writeBuffer(this.buffer, 0, this.scratch)
    this.device.queue.writeBuffer(this.materialBuffer, 0, this.materialScratch)
    this.device.queue.writeBuffer(this.lightsBuffer, 0, this.lightsScratch)
    this.primCount_ = records.length
    this.materialCount_ = materials.length
    this.lightCount_ = lightIndices.length
    this.uploadedVersion = source.version
    return true
  }

  /** One-off upload of raw primitives (parity harness). */
  uploadPrimitives(prims: Primitive[]): void {
    this.sync({
      version: this.uploadedVersion + 1,
      records: () => prims.map((prim) => ({ prim, materialIdx: 0, flags: 0 })),
      materials: () => [],
    })
  }

  dispose(): void {
    this.buffer.destroy()
    this.materialBuffer.destroy()
    this.lightsBuffer.destroy()
  }
}

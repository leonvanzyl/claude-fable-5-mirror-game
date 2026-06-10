/**
 * Serializes primitives into the GPU scene storage buffer using ONLY
 * layout.ts constants. Full rewrite only when the scene version changes;
 * primCount is kept exact (robust-buffer-access clamps OOB reads silently —
 * an inflated count would hide bugs). No staging rings (REQUIREMENTS §5.1).
 */
import type { Primitive } from '../core/intersect'
import {
  PRIM_BUDGET,
  SCENE_BUFFER_SIZE,
  writePrimRecord,
  type PrimRecordInput,
} from './layout'

export interface ScenePrimSource {
  /** Monotonic version counter; upload happens only when it changes. */
  version: number
  records(): PrimRecordInput[]
}

export class SceneBuffer {
  readonly buffer: GPUBuffer
  private uploadedVersion = -1
  private primCount_ = 0
  private readonly scratch = new ArrayBuffer(SCENE_BUFFER_SIZE)

  constructor(private readonly device: GPUDevice) {
    this.buffer = device.createBuffer({
      label: 'scene-prims',
      size: SCENE_BUFFER_SIZE,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    })
  }

  get primCount(): number {
    return this.primCount_
  }

  /** Upload if the source version changed. Returns true when re-uploaded. */
  sync(source: ScenePrimSource): boolean {
    if (source.version === this.uploadedVersion) return false
    const records = source.records()
    if (records.length > PRIM_BUDGET) {
      throw new Error(`scene exceeds the primitive budget: ${records.length} > ${PRIM_BUDGET}`)
    }
    for (let i = 0; i < records.length; i++) {
      writePrimRecord(this.scratch, i, records[i]!)
    }
    this.device.queue.writeBuffer(this.buffer, 0, this.scratch)
    this.primCount_ = records.length
    this.uploadedVersion = source.version
    return true
  }

  /** One-off upload of raw primitives (parity harness). */
  uploadPrimitives(prims: Primitive[]): void {
    this.sync({
      version: this.uploadedVersion + 1,
      records: () => prims.map((prim) => ({ prim, materialIdx: 0, flags: 0 })),
    })
  }

  dispose(): void {
    this.buffer.destroy()
  }
}

import { describe, expect, it } from 'vitest'
import {
  LIGHTS_UNIFORM_SIZE,
  MATERIAL_BUFFER_SIZE,
  MATERIAL_STRIDE_BYTES,
  MATERIAL_STRIDE_WORDS,
  writeLightsUniform,
  writeMaterialRecord,
} from '../../src/gpu/layout'
import { makeMaterial } from '../../src/scene/Material'
import { vec3 } from '../../src/math/vec3'

describe('material record byte-golden (REQUIREMENTS §5.1)', () => {
  it('locks the contract numbers', () => {
    expect(MATERIAL_STRIDE_BYTES).toBe(48)
    expect(MATERIAL_STRIDE_WORDS).toBe(12)
    expect(LIGHTS_UNIFORM_SIZE).toBe(16)
  })

  it('serializes every field at its documented offset', () => {
    const buf = new ArrayBuffer(MATERIAL_STRIDE_BYTES)
    writeMaterialRecord(buf, 0, {
      albedo: vec3(0.25, 0.5, 0.75),
      roughness: 0.125,
      emissive: vec3(1, 0.875, 0.5),
      emissiveStrength: 40,
      metallic: 1,
    })
    const f32 = Array.from(new Float32Array(buf))
    // Hand-written expected words (all chosen exactly representable in f32).
    expect(f32).toEqual([0.25, 0.5, 0.75, 0.125, 1, 0.875, 0.5, 40, 1, 0, 0, 0])
  })

  it('writes at the correct slot offset (48-byte stride)', () => {
    const buf = new ArrayBuffer(MATERIAL_BUFFER_SIZE)
    writeMaterialRecord(buf, 2, makeMaterial({ albedo: vec3(1, 0, 0) }))
    const f32 = new Float32Array(buf)
    expect(f32[2 * 12]).toBe(1) // albedo.r at slot 2
    expect(f32[0]).toBe(0) // slot 0 untouched
  })

  it('overwriting a slot leaves no stale lanes', () => {
    const buf = new ArrayBuffer(MATERIAL_STRIDE_BYTES)
    writeMaterialRecord(buf, 0, makeMaterial({ emissive: vec3(9, 9, 9), emissiveStrength: 9 }))
    writeMaterialRecord(buf, 0, makeMaterial({ albedo: vec3(0.1, 0.1, 0.1) }))
    const f32 = new Float32Array(buf)
    expect(f32[4]).toBe(0)
    expect(f32[7]).toBe(0)
  })
})

describe('lights uniform byte-golden', () => {
  it('packs (count, idx0, idx1, idx2)', () => {
    const buf = new ArrayBuffer(LIGHTS_UNIFORM_SIZE)
    writeLightsUniform(buf, [9, 4])
    expect(Array.from(new Uint32Array(buf))).toEqual([2, 9, 4, 0])
  })

  it('caps at MAX_LIGHTS and zero-fills empties', () => {
    const buf = new ArrayBuffer(LIGHTS_UNIFORM_SIZE)
    writeLightsUniform(buf, [1, 2, 3, 4, 5])
    expect(Array.from(new Uint32Array(buf))).toEqual([3, 1, 2, 3])
    writeLightsUniform(buf, [])
    expect(Array.from(new Uint32Array(buf))).toEqual([0, 0, 0, 0])
  })
})

import { describe, expect, it } from 'vitest'
import {
  FRAME_UNIFORM_SIZE,
  KIND_BOX,
  KIND_CAPSULE,
  KIND_DISC,
  KIND_PLANE,
  KIND_QUAD,
  KIND_SPHERE,
  PRIM_BUDGET,
  PRIM_STRIDE_BYTES,
  PRIM_STRIDE_WORDS,
  BEAM_SLOT_START,
  writeFrameUniform,
  writePrimRecord,
} from '../../src/gpu/layout'
import { quat } from '../../src/math/quat'
import { vec3 } from '../../src/math/vec3'

// Byte-golden tests (REQUIREMENTS §5.1): serialized records are asserted
// against HAND-WRITTEN expected word arrays. If these break, the WGSL side
// must change in the same commit (pairing rule §5.4).

describe('layout constants', () => {
  it('locks the contract numbers', () => {
    expect(FRAME_UNIFORM_SIZE).toBe(112)
    expect(PRIM_STRIDE_BYTES).toBe(80)
    expect(PRIM_STRIDE_WORDS).toBe(20)
    expect(PRIM_BUDGET).toBe(80)
    expect(BEAM_SLOT_START).toBe(64)
    expect(KIND_PLANE).toBe(0)
    expect(KIND_SPHERE).toBe(1)
    expect(KIND_BOX).toBe(2)
    expect(KIND_QUAD).toBe(3)
    expect(KIND_DISC).toBe(4)
    expect(KIND_CAPSULE).toBe(5)
  })
})

describe('writeFrameUniform byte-golden', () => {
  it('serializes every field at its documented offset', () => {
    const buf = new ArrayBuffer(FRAME_UNIFORM_SIZE)
    writeFrameUniform(buf, {
      camera: {
        position: vec3(1, 2, 3),
        right: vec3(0.1, 0.2, 0.3),
        up: vec3(0.4, 0.5, 0.6),
        forward: vec3(0.7, 0.8, 0.9),
        tanHalfFov: 0.5773,
        aspect: 1.5,
      },
      width: 640,
      height: 360,
      renderMode: 2,
      timeSeconds: 12.25,
      primCount: 9,
      rngFrame: 1234,
      beamCount: 5,
      maxBounces: 6,
      accumN: 77,
      jitter: true,
    })
    const f32 = new Float32Array(buf)
    const u32 = new Uint32Array(buf)

    // Hand-written expected floats (offsets from the layout.ts comment).
    const expectF32: [number, number][] = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0.5773],
      [4, 0.1],
      [5, 0.2],
      [6, 0.3],
      [7, 1.5],
      [8, 0.4],
      [9, 0.5],
      [10, 0.6],
      [11, 12.25],
      [12, 0.7],
      [13, 0.8],
      [14, 0.9],
      [15, 0],
      [16, 640],
      [17, 360],
      [18, 1 / 640],
      [19, 1 / 360],
    ]
    for (const [idx, val] of expectF32) {
      expect(f32[idx], `f32[${idx}]`).toBeCloseTo(val, 5)
    }
    expect(u32[20]).toBe(9) // primCount
    expect(u32[21]).toBe(2) // renderMode
    expect(u32[22]).toBe(1234) // rngFrame
    expect(u32[23]).toBe(5) // beamCount
    expect(u32[24]).toBe(6) // maxBounces
    expect(u32[25]).toBe(77) // accumN
    expect(u32[26]).toBe(1) // jitter
    expect(u32[27]).toBe(0) // pad
  })
})

describe('writePrimRecord byte-goldens (one per kind)', () => {
  function recordWords(input: Parameters<typeof writePrimRecord>[2], slot = 0) {
    const buf = new ArrayBuffer((slot + 1) * PRIM_STRIDE_BYTES)
    writePrimRecord(buf, slot, input)
    const base = slot * PRIM_STRIDE_WORDS
    return {
      f32: Array.from(new Float32Array(buf).slice(base, base + PRIM_STRIDE_WORDS)),
      u32: Array.from(new Uint32Array(buf).slice(base, base + PRIM_STRIDE_WORDS)),
    }
  }

  it('plane', () => {
    const { f32, u32 } = recordWords({
      prim: { kind: 'plane', normal: vec3(0, 1, 0), d: 2.5 },
      materialIdx: 3,
      flags: 5,
    })
    expect(u32.slice(0, 4)).toEqual([0, 3, 5, 0])
    expect(f32.slice(4, 8)).toEqual([0, 1, 0, 2.5])
    expect(f32.slice(8, 20)).toEqual(new Array<number>(12).fill(0))
  })

  it('sphere', () => {
    const { f32, u32 } = recordWords({
      prim: { kind: 'sphere', center: vec3(1, -2, 3), radius: 0.5 },
      materialIdx: 1,
      flags: 0,
    })
    expect(u32.slice(0, 4)).toEqual([1, 1, 0, 0])
    expect(f32.slice(4, 8)).toEqual([1, -2, 3, 0.5])
  })

  it('box', () => {
    const { f32, u32 } = recordWords({
      prim: { kind: 'box', min: vec3(-1, 0, -2), max: vec3(1, 2, 2) },
      materialIdx: 0,
      flags: 9, // MIRROR | PICKABLE
    })
    expect(u32.slice(0, 4)).toEqual([2, 0, 9, 0])
    expect(f32.slice(4, 8)).toEqual([-1, 0, -2, 0])
    expect(f32.slice(8, 12)).toEqual([1, 2, 2, 0])
  })

  it('quad', () => {
    const { f32, u32 } = recordWords({
      prim: {
        kind: 'quad',
        center: vec3(0, 2, -4),
        rotation: quat(0.1, 0.2, 0.3, 0.9),
        halfX: 6,
        halfY: 2,
      },
      materialIdx: 2,
      flags: 1,
    })
    expect(u32.slice(0, 4)).toEqual([3, 2, 1, 0])
    expect(f32.slice(4, 8)).toEqual([0, 2, -4, 0])
    expect(f32[8]).toBeCloseTo(0.1, 6)
    expect(f32[9]).toBeCloseTo(0.2, 6)
    expect(f32[10]).toBeCloseTo(0.3, 6)
    expect(f32[11]).toBeCloseTo(0.9, 6)
    expect(f32.slice(12, 16)).toEqual([6, 2, 0, 0])
  })

  it('disc', () => {
    const { f32, u32 } = recordWords({
      prim: {
        kind: 'disc',
        center: vec3(5, 2, 0),
        rotation: quat(0, 0.7071, 0, 0.7071),
        radius: 0.5,
      },
      materialIdx: 4,
      flags: 4, // RECEIVER
    })
    expect(u32.slice(0, 4)).toEqual([4, 4, 4, 0])
    expect(f32.slice(4, 8)).toEqual([5, 2, 0, 0.5])
    expect(f32[8]).toBeCloseTo(0, 6)
    expect(f32[9]).toBeCloseTo(0.7071, 6)
    expect(f32[10]).toBeCloseTo(0, 6)
    expect(f32[11]).toBeCloseTo(0.7071, 6)
  })

  it('capsule', () => {
    const { f32, u32 } = recordWords({
      prim: { kind: 'capsule', a: vec3(0, -1, 0), b: vec3(0, 1, 0), radius: 0.4 },
      materialIdx: 0,
      flags: 16, // BEAM_SEGMENT
    })
    expect(u32.slice(0, 4)).toEqual([5, 0, 16, 0])
    // 0.4 is not exactly representable in f32 — compare the f32 quantization.
    expect(f32.slice(4, 8)).toEqual([0, -1, 0, Math.fround(0.4)])
    expect(f32.slice(8, 12)).toEqual([0, 1, 0, 0])
  })

  it('writes at the correct slot offset (stride check)', () => {
    const { f32 } = recordWords(
      { prim: { kind: 'sphere', center: vec3(7, 8, 9), radius: 1 }, materialIdx: 0, flags: 0 },
      3,
    )
    // recordWords already slices at slot 3 — the values landing there proves
    // the 80-byte stride.
    expect(f32.slice(4, 8)).toEqual([7, 8, 9, 1])
  })

  it('overwriting a slot leaves no stale lanes', () => {
    const buf = new ArrayBuffer(PRIM_STRIDE_BYTES)
    writePrimRecord(buf, 0, {
      prim: {
        kind: 'quad',
        center: vec3(1, 1, 1),
        rotation: quat(0.5, 0.5, 0.5, 0.5),
        halfX: 2,
        halfY: 2,
      },
      materialIdx: 7,
      flags: 63,
    })
    writePrimRecord(buf, 0, {
      prim: { kind: 'plane', normal: vec3(0, 0, 1), d: 0 },
      materialIdx: 0,
      flags: 0,
    })
    const f32 = new Float32Array(buf)
    // Old quad quat/extent lanes must be zeroed.
    expect(Array.from(f32.slice(8, 20))).toEqual(new Array<number>(12).fill(0))
  })
})

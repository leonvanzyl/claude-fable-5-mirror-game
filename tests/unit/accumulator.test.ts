import { describe, expect, it } from 'vitest'
import { ACCUM_CAP, Accumulator, IDLE_DELAY_MS } from '../../src/render/Accumulator'

describe('Accumulator state machine (F07)', () => {
  it('moving frames: frozen seed, no accumulation, moving bounces', () => {
    const acc = new Accumulator(3, 6)
    const q = acc.beginFrame(1, 1, 0, 1000)
    expect(q).toEqual({
      dispatch: true,
      accumN: 0,
      rngFrame: 0,
      maxBounces: 3,
      jitter: false,
    })
    expect(acc.accumFrames).toBe(0)
  })

  it('starts accumulating after the idle delay; rngFrame varies (R3)', () => {
    const acc = new Accumulator(3, 6)
    acc.beginFrame(1, 1, 0, 1000)
    // Still inside the idle window.
    const early = acc.beginFrame(1, 1, 0, 1000 + IDLE_DELAY_MS - 1)
    expect(early.jitter).toBe(false)
    // Past the window: accumulation begins, n and seed advance per frame.
    const q0 = acc.beginFrame(1, 1, 0, 1000 + IDLE_DELAY_MS)
    const q1 = acc.beginFrame(1, 1, 0, 1000 + IDLE_DELAY_MS + 16)
    expect(q0).toMatchObject({ accumN: 0, rngFrame: 0, maxBounces: 6, jitter: true })
    expect(q1).toMatchObject({ accumN: 1, rngFrame: 1, maxBounces: 6, jitter: true })
    expect(acc.accumFrames).toBe(2)
  })

  it('any version bump resets accumulation to zero', () => {
    const acc = new Accumulator()
    acc.beginFrame(1, 1, 0, 0)
    for (let i = 0; i < 10; i++) acc.beginFrame(1, 1, 0, IDLE_DELAY_MS + i * 16)
    expect(acc.accumFrames).toBeGreaterThan(5)
    // Camera moved.
    const q = acc.beginFrame(2, 1, 0, IDLE_DELAY_MS + 200)
    expect(q.accumN).toBe(0)
    expect(q.jitter).toBe(false)
    expect(acc.accumFrames).toBe(0)
  })

  it('scene version and render mode changes also reset', () => {
    const acc = new Accumulator()
    acc.beginFrame(1, 1, 0, 0)
    acc.beginFrame(1, 1, 0, IDLE_DELAY_MS)
    expect(acc.accumFrames).toBe(1)
    acc.beginFrame(1, 2, 0, IDLE_DELAY_MS + 16)
    expect(acc.accumFrames).toBe(0)
    acc.beginFrame(1, 2, 0, IDLE_DELAY_MS * 2 + 32)
    expect(acc.accumFrames).toBe(1)
    acc.beginFrame(1, 2, 5, IDLE_DELAY_MS * 2 + 48)
    expect(acc.accumFrames).toBe(0)
  })

  it('caps at ACCUM_CAP then stops dispatching entirely', () => {
    const acc = new Accumulator()
    acc.beginFrame(1, 1, 0, 0)
    let t = IDLE_DELAY_MS
    for (let i = 0; i < ACCUM_CAP; i++) {
      const q = acc.beginFrame(1, 1, 0, t)
      expect(q.dispatch).toBe(true)
      t += 16
    }
    expect(acc.accumFrames).toBe(ACCUM_CAP)
    const paused = acc.beginFrame(1, 1, 0, t)
    expect(paused.dispatch).toBe(false)
    // A change wakes it back up.
    const woken = acc.beginFrame(2, 1, 0, t + 16)
    expect(woken.dispatch).toBe(true)
    expect(acc.accumFrames).toBe(0)
  })

  it('invalidate() resets (resize/renderScale path)', () => {
    const acc = new Accumulator()
    acc.beginFrame(1, 1, 0, 0)
    acc.beginFrame(1, 1, 0, IDLE_DELAY_MS)
    expect(acc.accumFrames).toBe(1)
    acc.invalidate(IDLE_DELAY_MS + 1)
    expect(acc.accumFrames).toBe(0)
    // And the idle timer restarted.
    const q = acc.beginFrame(1, 1, 0, IDLE_DELAY_MS + 2)
    expect(q.jitter).toBe(false)
  })

  it('disabled (golden determinism): always moving-quality frames', () => {
    const acc = new Accumulator()
    acc.enabled = false
    acc.beginFrame(1, 1, 0, 0)
    const q = acc.beginFrame(1, 1, 0, IDLE_DELAY_MS * 100)
    expect(q.jitter).toBe(false)
    expect(q.rngFrame).toBe(0)
    expect(acc.accumFrames).toBe(0)
  })
})

import { describe, expect, it } from 'vitest'

// Feature 01 sanity: vitest runs with zero browser machinery.
describe('sanity', () => {
  it('arithmetic works and the runner is alive', () => {
    expect(1 + 1).toBe(2)
  })

  it('has no DOM ambient leakage in the node environment', () => {
    expect(typeof globalThis.document).toBe('undefined')
  })
})

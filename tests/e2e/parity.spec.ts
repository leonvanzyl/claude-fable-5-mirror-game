import { expect, test } from '@playwright/test'
import { collectPageErrors, hookSnapshot, waitForReadyOrError } from './utils'

/**
 * THE PERMANENT DRIFT GATE (REQUIREMENTS §5.4 pairing rule, §10 L1).
 * GPU traces (primId, t) at 64×64 over fixtures.miniChamber — all six
 * primitive kinds — and the CPU kernel traces identical rays in-page.
 * This spec stays in the suite forever. Do not weaken the thresholds.
 */
test('parity: GPU and CPU tracers agree on primId and t', async ({ page }) => {
  const errors = collectPageErrors(page)

  await page.goto('/')
  await waitForReadyOrError(page)

  const s0 = await hookSnapshot(page)
  expect(s0.errors, s0.errors.join(' | ')).toEqual([])

  const result = await page.evaluate(async () => {
    const h = window.__mirrorforge
    if (!h.runParityCheck) throw new Error('runParityCheck not wired')
    return h.runParityCheck()
  })

  expect(result.agreeRatio, `agreeRatio ${result.agreeRatio}`).toBeGreaterThanOrEqual(0.99)
  expect(result.maxTErr, `maxTErr ${result.maxTErr}`).toBeLessThanOrEqual(1e-3)

  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

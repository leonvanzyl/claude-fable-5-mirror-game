import { expect, test } from '@playwright/test'
import { collectPageErrors, hookSnapshot, waitForReadyOrError } from './utils'

/**
 * Golden image (REQUIREMENTS §10 L3) — regression net only, exclusively in
 * deterministic mode: fixed camera, frozen RNG seed (accumulation disabled →
 * moving-quality frames), 1 spp, fixed renderScale 0.75, fixed viewport.
 * Compared at maxDiffPixelRatio 0.02. If this flakes across environments,
 * demote to artifact-only (do not chase it).
 */
test('f07 golden: deterministic 1-spp beauty frame matches the golden', async ({ page }) => {
  const errors = collectPageErrors(page)

  await page.goto('/?scene=dev')
  await waitForReadyOrError(page)

  // Deterministic mode: no accumulation, frozen seed, beauty.
  await page.evaluate(() => {
    window.__mirrorforge.setAccumulationEnabled!(false)
    window.__mirrorforge.setRenderMode!(0)
  })
  // A few frames so the deterministic image is presented.
  await page.waitForTimeout(300)

  const shot = await page.screenshot()
  expect(shot).toMatchSnapshot('f07-golden.png', { maxDiffPixelRatio: 0.02 })

  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

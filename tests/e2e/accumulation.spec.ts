import { expect, test } from '@playwright/test'
import { collectPageErrors, hookSnapshot, meanAbsDiff, waitForReadyOrError } from './utils'

test('f07 accumulation: counts while idle, resets on nudge, converges', async ({ page }) => {
  const errors = collectPageErrors(page)

  await page.goto('/')
  await waitForReadyOrError(page)

  // accumFrames increments while idle.
  await page.waitForFunction(() => window.__mirrorforge.accumFrames > 5, undefined, {
    timeout: 15_000,
  })

  // Synthetic camera nudge resets accumulation to zero.
  const vp = page.viewportSize()!
  const cx = Math.round(vp.width / 2)
  const cy = Math.round(vp.height / 2)
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 30, cy)
  await page.mouse.up()
  const justAfter = await page.evaluate(() => window.__mirrorforge.accumFrames)
  expect(justAfter, 'nudge resets accumFrames').toBeLessThan(3)

  // Convergence: consecutive-frame noise shrinks as the mean accumulates.
  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 4, undefined, {
    timeout: 15_000,
  })
  const early1 = await page.screenshot()
  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 7, undefined, {
    timeout: 15_000,
  })
  const early2 = await page.screenshot()
  const diffEarly = await meanAbsDiff(page, early1, early2)

  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 60, undefined, {
    timeout: 30_000,
  })
  const late1 = await page.screenshot()
  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 66, undefined, {
    timeout: 15_000,
  })
  const late2 = await page.screenshot()
  const diffLate = await meanAbsDiff(page, late1, late2)

  expect(
    diffLate,
    `convergence: late diff ${diffLate.toFixed(4)} < early diff ${diffEarly.toFixed(4)}`,
  ).toBeLessThan(diffEarly)

  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { collectPageErrors, diffRatio, hookSnapshot, waitForReadyOrError } from './utils'

test('f05 orbit, zoom & resize: camera responds, resize stays clean', async ({ page }) => {
  const errors = collectPageErrors(page)

  await page.goto('/')
  await waitForReadyOrError(page)
  const s0 = await hookSnapshot(page)
  expect(s0.errors, s0.errors.join(' | ')).toEqual([])

  const vp = page.viewportSize()!
  const cx = Math.round(vp.width / 2)
  const cy = Math.round(vp.height / 2)

  const dump0 = await page.evaluate(() => window.__mirrorforge.dump!())
  const before = await page.screenshot()

  // Synthetic horizontal drag: orbit azimuth must change.
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(cx + i * 20, cy + i * 3)
  }
  await page.mouse.up()
  await page.waitForTimeout(150)

  const dump1 = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(
    Math.abs(dump1.camera.azimuth - dump0.camera.azimuth),
    'drag changes azimuth',
  ).toBeGreaterThan(0.1)

  // Before/after images differ by more than a noise threshold.
  mkdirSync('artifacts', { recursive: true })
  const after = await page.screenshot({ path: 'artifacts/f05-orbit.png' })
  const changed = await diffRatio(page, before, after)
  expect(changed, `image changed ratio ${changed}`).toBeGreaterThan(0.02)

  // Wheel zoom (negative deltaY = zoom in): distance decreases.
  await page.mouse.move(cx, cy)
  await page.mouse.wheel(0, -600)
  await page.waitForTimeout(150)
  const dump2 = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump2.camera.dist, 'wheel zooms in').toBeLessThan(dump1.camera.dist)

  // Resize: debounced single-owner path reallocates targets; no errors.
  // Poll for the new internal resolution instead of trusting wall-clock
  // margins (robust against CI slowness).
  await page.setViewportSize({ width: 900, height: 600 })
  await page.waitForFunction(
    (expected) => window.__mirrorforge.dump!().resolution[0] === expected,
    Math.round(900 * 0.75),
    { timeout: 10_000 },
  )
  const dump3 = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump3.renderScale).toBeCloseTo(0.75, 5)
  expect(dump3.resolution[0]).toBe(Math.round(900 * dump3.renderScale))
  expect(dump3.resolution[1]).toBe(Math.round(600 * dump3.renderScale))

  // Frame loop alive after resize.
  const f0 = (await hookSnapshot(page)).frameCount
  await page.waitForTimeout(300)
  const s1 = await hookSnapshot(page)
  expect(s1.frameCount).toBeGreaterThan(f0)
  expect(s1.errors).toEqual([])

  writeFileSync(
    'artifacts/f05-state.json',
    JSON.stringify({ dump0, dump1, dump2, dump3 }, null, 2),
  )

  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

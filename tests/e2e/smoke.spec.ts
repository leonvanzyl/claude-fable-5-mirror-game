import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

// Console noise that is not a product failure (Feature 01 allowlist).
const CONSOLE_ALLOWLIST = [/\[vite\]/i, /favicon\.ico/i]

interface HookSnapshot {
  ready: boolean
  frameCount: number
  fps: number
  frameMs: number
  errors: string[]
}

test('f01 boot: WebGPU initializes, frames advance, canvas is non-black', async ({ page }) => {
  const consoleErrors: string[] = []
  const pageErrors: string[] = []
  page.on('console', (msg) => {
    // The favicon 404 reports a generic text; the URL is in location().url.
    const haystack = `${msg.text()} ${msg.location().url}`
    if (msg.type() === 'error' && !CONSOLE_ALLOWLIST.some((re) => re.test(haystack))) {
      consoleErrors.push(haystack)
    }
  })
  page.on('pageerror', (err) => pageErrors.push(String(err)))

  await page.goto('/')

  // Poll until the app is ready OR boot reported a reason — never a timeout
  // on a silent blank canvas.
  await page.waitForFunction(
    () => {
      const h = window.__mirrorforge
      return h !== undefined && (h.ready === true || h.errors.length > 0)
    },
    undefined,
    { timeout: 20_000 },
  )

  const snapshot = (): Promise<HookSnapshot> =>
    page.evaluate(() => {
      const h = window.__mirrorforge
      return {
        ready: h.ready,
        frameCount: h.frameCount,
        fps: h.fps,
        frameMs: h.frameMs,
        errors: [...h.errors],
      }
    })

  const s0 = await snapshot()
  expect(s0.errors, `boot reported errors: ${s0.errors.join(' | ')}`).toEqual([])
  expect(s0.ready).toBe(true)

  // frameCount strictly increases across 500 ms — the RAF loop is alive.
  await page.waitForTimeout(500)
  const s1 = await snapshot()
  expect(s1.frameCount).toBeGreaterThan(s0.frameCount)
  expect(s1.errors).toEqual([])

  // Artifacts: screenshot + state dump (REQUIREMENTS §5.10).
  mkdirSync('artifacts', { recursive: true })
  const png = await page.screenshot({ path: 'artifacts/f01-boot.png' })
  writeFileSync('artifacts/f01-state.json', JSON.stringify(s1, null, 2))

  // Decode the PNG in-test (via the browser, zero extra deps) and assert the
  // center pixel is non-black.
  const b64 = (png as unknown as { toString(enc: string): string }).toString('base64')
  const center = await page.evaluate(async (data: string) => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error('2d context unavailable for PNG decode')
    ctx.drawImage(img, 0, 0)
    const px = ctx.getImageData(Math.floor(img.width / 2), Math.floor(img.height / 2), 1, 1).data
    return [px[0], px[1], px[2]] as [number, number, number]
  }, b64)
  const [r, g, b] = center
  expect(r + g + b, `center pixel rgb(${r},${g},${b}) should be non-black`).toBeGreaterThan(30)

  expect(consoleErrors, `console errors: ${consoleErrors.join(' | ')}`).toEqual([])
  expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([])
})

test('f01 unsupported: killing WebGPU yields the reason screen, not a timeout', async ({
  page,
}) => {
  // Simulate an unsupported browser by shadowing navigator.gpu before boot.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true })
  })
  await page.goto('/')

  // Boot must surface the reason through the hook — never hang silently.
  await page.waitForFunction(
    () => {
      const h = window.__mirrorforge
      return h !== undefined && h.errors.length > 0
    },
    undefined,
    { timeout: 20_000 },
  )

  const errors = await page.evaluate(() => [...window.__mirrorforge.errors])
  expect(errors.some((e) => e.includes('WebGPU unavailable'))).toBe(true)
  expect(await page.evaluate(() => window.__mirrorforge.ready)).toBe(false)

  // The styled reason panel is visible and names the concrete cause.
  await expect(page.locator('#unsupported-screen')).toBeVisible()
  await expect(page.locator('#unsupported-reason')).toContainText('navigator.gpu is undefined')
})

/** Shared e2e helpers (not a spec file). */
import type { Page } from '@playwright/test'

export interface HookSnapshot {
  ready: boolean
  frameCount: number
  fps: number
  frameMs: number
  errors: string[]
}

// Console noise that is not a product failure.
export const CONSOLE_ALLOWLIST = [/\[vite\]/i, /favicon\.ico/i]

export interface ErrorCollector {
  consoleErrors: string[]
  pageErrors: string[]
}

export function collectPageErrors(page: Page): ErrorCollector {
  const collector: ErrorCollector = { consoleErrors: [], pageErrors: [] }
  page.on('console', (msg) => {
    const haystack = `${msg.text()} ${msg.location().url}`
    if (msg.type() === 'error' && !CONSOLE_ALLOWLIST.some((re) => re.test(haystack))) {
      collector.consoleErrors.push(haystack)
    }
  })
  page.on('pageerror', (err) => collector.pageErrors.push(String(err)))
  return collector
}

/** Poll until ready OR errors are populated — never a silent timeout. */
export async function waitForReadyOrError(page: Page, timeout = 20_000): Promise<void> {
  await page.waitForFunction(
    () => {
      const h = window.__mirrorforge
      return h !== undefined && (h.ready === true || h.errors.length > 0)
    },
    undefined,
    { timeout },
  )
}

export function hookSnapshot(page: Page): Promise<HookSnapshot> {
  return page.evaluate(() => {
    const h = window.__mirrorforge
    return {
      ready: h.ready,
      frameCount: h.frameCount,
      fps: h.fps,
      frameMs: h.frameMs,
      errors: [...h.errors],
    }
  })
}

/**
 * Decode a PNG screenshot in the browser (zero extra deps) and sample the
 * given pixel coordinates. Returns [r,g,b] (0-255) per requested point.
 */
export async function samplePixels(
  page: Page,
  png: Uint8Array, // Playwright's Buffer extends Uint8Array; @types/node is off-whitelist
  points: { x: number; y: number }[],
): Promise<[number, number, number][]> {
  const b64 = (png as unknown as { toString(enc: string): string }).toString('base64')
  return page.evaluate(
    async (args: { data: string; points: { x: number; y: number }[] }) => {
      const img = new Image()
      img.src = `data:image/png;base64,${args.data}`
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const ctx = c.getContext('2d')
      if (!ctx) throw new Error('2d context unavailable for PNG decode')
      ctx.drawImage(img, 0, 0)
      return args.points.map((pt) => {
        const px = ctx.getImageData(
          Math.min(Math.max(0, Math.round(pt.x)), img.width - 1),
          Math.min(Math.max(0, Math.round(pt.y)), img.height - 1),
          1,
          1,
        ).data
        return [px[0], px[1], px[2]] as [number, number, number]
      })
    },
    { data: b64, points },
  )
}

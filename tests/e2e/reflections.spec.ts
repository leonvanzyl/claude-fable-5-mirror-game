import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { nearestHit } from '../../src/core/intersect'
import { buildDevChamber, DEV_CAMERA } from '../../src/levels/devChamber'
import { basisFromLookAt, primaryRay } from '../../src/scene/cameraBasis'
import { collectPageErrors, hookSnapshot, samplePixels, waitForReadyOrError } from './utils'

const SCENE = buildDevChamber().primitives()
const MIRROR_WALL_INDEX = 1 // back wall (metal mirror since F07)
const CHROME_SPHERE_INDEX = 5 // floor sphere

/**
 * CPU-locate interior pixels of one primitive with MAXIMUM spatial spread:
 * collect all grid candidates, then return the topmost, bottommost, leftmost
 * and rightmost — reflective surfaces mirror different chamber regions at
 * their extremes (top ≈ walls/sky, bottom ≈ floor).
 */
function interiorPixels(
  primIndex: number,
  w: number,
  h: number,
  tw: number,
  th: number,
): { x: number; y: number }[] {
  const cam = basisFromLookAt(DEV_CAMERA.position, DEV_CAMERA.target, DEV_CAMERA.fovY, tw / th)
  const found: { x: number; y: number }[] = []
  for (let gy = 2; gy < 62; gy++) {
    for (let gx = 2; gx < 62; gx++) {
      const cx = Math.round((w * gx) / 64)
      const cy = Math.round((h * gy) / 64)
      const ok = [
        [0, 0],
        [6, 0],
        [-6, 0],
        [0, 6],
        [0, -6],
      ].every(([dx, dy]) => {
        const tx = Math.min(tw - 1, Math.floor(((cx + dx! + 0.5) * tw) / w))
        const ty = Math.min(th - 1, Math.floor(((cy + dy! + 0.5) * th) / h))
        const hit = nearestHit(primaryRay(cam, tx, ty, tw, th), SCENE)
        return hit !== null && hit.primIndex === primIndex
      })
      if (ok) found.push({ x: cx, y: cy })
    }
  }
  if (found.length === 0) return []
  const byY = [...found].sort((a, b) => a.y - b.y)
  const byX = [...found].sort((a, b) => a.x - b.x)
  const picks = [byY[0]!, byY[byY.length - 1]!, byX[0]!, byX[byX.length - 1]!]
  // Dedupe.
  return picks.filter(
    (p, i) => picks.findIndex((q) => q.x === p.x && q.y === p.y) === i,
  )
}

test('f07 reflections: mirror surfaces show structure; fps floor holds', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = collectPageErrors(page)

  await page.goto('/?scene=dev')
  await waitForReadyOrError(page)
  const s0 = await hookSnapshot(page)
  expect(s0.errors, s0.errors.join(' | ')).toEqual([])

  const vp = page.viewportSize()!
  const w = vp.width
  const h = vp.height
  const dump0 = await page.evaluate(() => window.__mirrorforge.dump!())
  const [tw, th] = dump0.resolution

  // Let the image refine, then capture the signature artifact.
  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 30, undefined, {
    timeout: 20_000,
  })
  mkdirSync('artifacts', { recursive: true })
  const png = await page.screenshot({ path: 'artifacts/f07-reflections.png' })

  // Structural probes: reflective surfaces show VARIED content (they mirror
  // the chamber), unlike flat-lit diffuse surfaces.
  const wallPx = interiorPixels(MIRROR_WALL_INDEX, w, h, tw, th)
  const spherePx = interiorPixels(CHROME_SPHERE_INDEX, w, h, tw, th)
  expect(wallPx.length, 'mirror wall visible').toBeGreaterThanOrEqual(3)
  expect(spherePx.length, 'chrome sphere visible').toBeGreaterThanOrEqual(2)

  const wallSamples = await samplePixels(page, png, wallPx)
  const sphereSamples = await samplePixels(page, png, spherePx)
  const spread = (samples: [number, number, number][]) => {
    let lo = 255
    let hi = 0
    for (const s of samples) {
      const lum = 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2]
      lo = Math.min(lo, lum)
      hi = Math.max(hi, lum)
    }
    return hi - lo
  }
  expect(spread(wallSamples), 'mirror wall reflects varied content').toBeGreaterThan(15)
  expect(spread(sphereSamples), 'chrome sphere reflects varied content').toBeGreaterThan(15)

  // dump() reports the idle bounce budget while accumulating.
  const dumpIdle = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dumpIdle.bounces).toBe(6)

  // --- Perf floor (THE gate): hook fps ≥ 30 at renderScale 1.0 -------------
  await page.evaluate(() => window.__mirrorforge.setRenderScale!(1.0))
  // Wait for the new target size, then sample fps while ACTIVELY tracing —
  // samples taken after the 256-frame cap would measure the vsync ceiling
  // of the paused state, not trace throughput (F07 review finding).
  await page.waitForFunction(
    (expected) => window.__mirrorforge.dump!().resolution[0] === expected,
    Math.round(w * 1.0),
    { timeout: 10_000 },
  )
  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 8, undefined, {
    timeout: 10_000,
  })
  const fpsSamples: number[] = []
  for (let i = 0; i < 6; i++) {
    const s = await page.evaluate(() => ({
      fps: window.__mirrorforge.fps,
      n: window.__mirrorforge.accumFrames,
    }))
    if (s.n < 250) fpsSamples.push(s.fps) // only while dispatching
    await page.waitForTimeout(150)
  }
  expect(fpsSamples.length, 'sampled while actively tracing').toBeGreaterThanOrEqual(3)
  const fps = fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length
  writeFileSync(
    'artifacts/f07-state.json',
    JSON.stringify({ dump: dumpIdle, fpsAtScale1: fps, fpsSamples }, null, 2),
  )
  expect(fps, `fps at renderScale 1.0 = ${fps.toFixed(1)}`).toBeGreaterThanOrEqual(30)

  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { nearestHit } from '../../src/core/intersect'
import { buildDevChamber, DEV_CAMERA } from '../../src/levels/devChamber'
import { basisFromLookAt, primaryRay } from '../../src/scene/cameraBasis'
import { collectPageErrors, hookSnapshot, samplePixels, waitForReadyOrError } from './utils'

const SCENE = buildDevChamber().primitives()

/** CPU-find deep-interior pixels of the given primitive index. */
function findInteriorPixels(
  primIndex: number,
  w: number,
  h: number,
  count: number,
): { x: number; y: number }[] {
  const cam = basisFromLookAt(DEV_CAMERA.position, DEV_CAMERA.target, DEV_CAMERA.fovY, w / h)
  const pixels: { x: number; y: number }[] = []
  for (let gy = 2; gy < 30; gy++) {
    for (let gx = 2; gx < 30; gx++) {
      const x = Math.round((w * gx) / 32)
      const y = Math.round((h * gy) / 32)
      const neighborhood = [
        [0, 0],
        [5, 0],
        [-5, 0],
        [0, 5],
        [0, -5],
      ].map(([dx, dy]) => {
        const hit = nearestHit(primaryRay(cam, x + dx!, y + dy!, w, h), SCENE)
        return hit ? hit.primIndex : -1
      })
      if (neighborhood.every((id) => id === primIndex)) {
        const tooClose = pixels.some((p) => Math.abs(p.x - x) < 8 && Math.abs(p.y - y) < 8)
        if (!tooClose) pixels.push({ x, y })
        if (pixels.length >= count) return pixels
      }
    }
  }
  return pixels
}

function findInteriorPixel(
  primIndex: number,
  w: number,
  h: number,
): { x: number; y: number } | null {
  return findInteriorPixels(primIndex, w, h, 1)[0] ?? null
}

test('f04 dev chamber: visible primitives render; render modes switch', async ({ page }) => {
  const errors = collectPageErrors(page)

  await page.goto('/?scene=dev')
  await waitForReadyOrError(page)

  const s0 = await hookSnapshot(page)
  expect(s0.errors, s0.errors.join(' | ')).toEqual([])

  const vp = page.viewportSize()!
  const w = vp.width
  const h = vp.height

  // dump() reports the exact primCount of the dev chamber.
  const dump = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump.primCount).toBe(SCENE.length)
  expect(dump.resolution[0]).toBeGreaterThan(0)

  // Artifact: normals view with visible dev primitives (beauty is the boot
  // default since F06 — this spec exercises the debug views).
  await page.evaluate(() => window.__mirrorforge.setRenderMode!(1))
  await page.waitForTimeout(200)
  mkdirSync('artifacts', { recursive: true })
  await page.screenshot({ path: 'artifacts/f04-all-primitives.png' })
  writeFileSync('artifacts/f04-state.json', JSON.stringify(dump, null, 2))

  // Interior pixels for a spread of primitive kinds (box=3, disc=4,
  // capsule=5 in devChamber order; 0=floor plane, 1=back wall).
  const floorPixels = findInteriorPixels(0, w, h, 2)
  const floorPx = floorPixels[0] ?? null
  const boxPx = findInteriorPixel(3, w, h)
  const discPx = findInteriorPixel(4, w, h)
  const capsulePx = findInteriorPixel(5, w, h)
  expect(floorPx, 'floor visible').not.toBeNull()
  expect(floorPixels.length, 'floor has two interior probes').toBeGreaterThanOrEqual(2)
  expect(boxPx, 'box visible').not.toBeNull()
  expect(discPx, 'disc visible').not.toBeNull()
  expect(capsulePx, 'capsule visible').not.toBeNull()

  // Render mode 2: prim-ID as color — FLAT per object, distinct across
  // objects.
  await page.evaluate(() => window.__mirrorforge.setRenderMode!(2))
  await page.waitForTimeout(150)
  const pngMode2 = await page.screenshot()
  const [floorId, floorIdB, boxId, discId, capsuleId] = await samplePixels(page, pngMode2, [
    floorPixels[0]!,
    floorPixels[1]!,
    boxPx!,
    discPx!,
    capsulePx!,
  ])
  // Flat: two pixels of the same floor primitive are identical (±1 for encoding).
  for (let ch = 0; ch < 3; ch++) {
    expect(Math.abs(floorId![ch]! - floorIdB![ch]!)).toBeLessThanOrEqual(1)
  }
  // Distinct: different objects get different colors.
  const differs = (a: number[], b: number[]) =>
    Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!) + Math.abs(a[2]! - b[2]!) > 20
  expect(differs(floorId!, boxId!), 'floor vs box id colors differ').toBe(true)
  expect(differs(boxId!, discId!), 'box vs disc id colors differ').toBe(true)
  expect(differs(discId!, capsuleId!), 'disc vs capsule id colors differ').toBe(true)

  // Render mode 3: hit-t grayscale (r ≈ g ≈ b, nearer < farther).
  await page.evaluate(() => window.__mirrorforge.setRenderMode!(3))
  await page.waitForTimeout(150)
  const pngMode3 = await page.screenshot()
  const [grayNear, grayFar] = await samplePixels(page, pngMode3, [boxPx!, floorPx!])
  expect(Math.abs(grayNear![0]! - grayNear![1]!)).toBeLessThanOrEqual(2)
  expect(Math.abs(grayNear![1]! - grayNear![2]!)).toBeLessThanOrEqual(2)
  expect(Math.abs(grayFar![0]! - grayFar![1]!)).toBeLessThanOrEqual(2)

  // Back to normals mode.
  await page.evaluate(() => window.__mirrorforge.setRenderMode!(1))
  await page.waitForTimeout(100)

  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

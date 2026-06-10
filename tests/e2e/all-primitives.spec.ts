import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { nearestHit } from '../../src/core/intersect'
import { buildDevChamber, DEV_CAMERA } from '../../src/levels/devChamber'
import { basisFromLookAt, primaryRay } from '../../src/scene/cameraBasis'
import { collectPageErrors, hookSnapshot, samplePixels, waitForReadyOrError } from './utils'

const SCENE = buildDevChamber().primitives()

/** CPU-find a deep-interior pixel of the given primitive index. */
function findInteriorPixel(
  primIndex: number,
  w: number,
  h: number,
): { x: number; y: number } | null {
  const cam = basisFromLookAt(DEV_CAMERA.position, DEV_CAMERA.target, DEV_CAMERA.fovY, w / h)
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
      if (neighborhood.every((id) => id === primIndex)) return { x, y }
    }
  }
  return null
}

test('f04 all primitives: every kind renders; render modes switch', async ({ page }) => {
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

  // Artifact: normals view with every primitive kind visible (beauty is the
  // boot default since F06 — this spec exercises the debug views).
  await page.evaluate(() => window.__mirrorforge.setRenderMode!(1))
  await page.waitForTimeout(200)
  mkdirSync('artifacts', { recursive: true })
  await page.screenshot({ path: 'artifacts/f04-all-primitives.png' })
  writeFileSync('artifacts/f04-state.json', JSON.stringify(dump, null, 2))

  // Interior pixels for a spread of primitive kinds (box=3, sphere=4,
  // sphere=5, capsule=7 in devChamber order; 0=floor plane, 1=back wall).
  const floorPx = findInteriorPixel(0, w, h)
  const boxPx = findInteriorPixel(3, w, h)
  const spherePx = findInteriorPixel(4, w, h)
  const sphere2Px = findInteriorPixel(5, w, h)
  expect(floorPx, 'floor visible').not.toBeNull()
  expect(boxPx, 'box visible').not.toBeNull()
  expect(spherePx, 'sphere visible').not.toBeNull()
  expect(sphere2Px, 'second sphere visible').not.toBeNull()

  // Render mode 2: prim-ID as color — FLAT per object, distinct across
  // objects.
  await page.evaluate(() => window.__mirrorforge.setRenderMode!(2))
  await page.waitForTimeout(150)
  const pngMode2 = await page.screenshot()
  const spherePxB = { x: spherePx!.x + 6, y: spherePx!.y } // same object, 2nd pt
  const [floorId, boxId, sphereId, sphereIdB, sphere2Id] = await samplePixels(page, pngMode2, [
    floorPx!,
    boxPx!,
    spherePx!,
    spherePxB,
    sphere2Px!,
  ])
  // Flat: two pixels of the same sphere are identical (±1 for encoding).
  for (let ch = 0; ch < 3; ch++) {
    expect(Math.abs(sphereId![ch]! - sphereIdB![ch]!)).toBeLessThanOrEqual(1)
  }
  // Distinct: different objects get different colors.
  const differs = (a: number[], b: number[]) =>
    Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!) + Math.abs(a[2]! - b[2]!) > 20
  expect(differs(floorId!, boxId!), 'floor vs box id colors differ').toBe(true)
  expect(differs(boxId!, sphereId!), 'box vs sphere id colors differ').toBe(true)
  expect(differs(sphereId!, sphere2Id!), 'sphere vs sphere2 id colors differ').toBe(true)

  // Render mode 3: hit-t grayscale (r ≈ g ≈ b, nearer < farther).
  await page.evaluate(() => window.__mirrorforge.setRenderMode!(3))
  await page.waitForTimeout(150)
  const pngMode3 = await page.screenshot()
  const [grayNear, grayFar] = await samplePixels(page, pngMode3, [spherePx!, floorPx!])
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

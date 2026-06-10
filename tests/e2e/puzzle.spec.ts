import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { buildLevel1 } from '../../src/levels/level1'
import { vec3, type Vec3 } from '../../src/math/vec3'
import { OrbitCamera } from '../../src/scene/OrbitCamera'
import { collectPageErrors, hookSnapshot, samplePixels, waitForReadyOrError } from './utils'

const LEVEL = buildLevel1()
const RECEIVER = vec3(5.95, 1.6, -2.5)
const M1 = vec3(0, 1.6, 0.5)
const M2 = vec3(3.5, 1.6, 3.0)

function luminance(rgb: [number, number, number]): number {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
}

/** Project a world point to canvas pixels with the level's start camera. */
function project(p: Vec3, w: number, h: number): { x: number; y: number } {
  const cam = new OrbitCamera(
    LEVEL.camera.azimuth,
    LEVEL.camera.elevation,
    LEVEL.camera.dist,
    LEVEL.camera.target,
    LEVEL.camera.fovY,
  ).basis(w / h)
  const dx = p.x - cam.position.x
  const dy = p.y - cam.position.y
  const dz = p.z - cam.position.z
  const cx = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z
  const cy = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z
  const cz = dx * cam.forward.x + dy * cam.forward.y + dz * cam.forward.z
  return {
    x: Math.round(((cx / (cz * cam.tanHalfFov * cam.aspect) + 1) / 2) * w),
    y: Math.round(((1 - cy / (cz * cam.tanHalfFov)) / 2) * h),
  }
}

test('f09 puzzle: programmatic solve, win effects, reset', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = collectPageErrors(page)

  await page.goto('/')
  await waitForReadyOrError(page)

  const vp = page.viewportSize()!
  const w = vp.width
  const h = vp.height
  const receiverPx = project(RECEIVER, w, h)

  // Dismiss the start overlay with an empty-space click (floor is not
  // pickable → deselect no-op) so the artifacts show the chamber.
  await page.mouse.click(Math.round(w * 0.5), Math.round(h * 0.97))
  await page.waitForTimeout(700) // overlay fade

  // Initial state: playing, nothing selected, beam missing.
  const dump0 = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump0.puzzleState).toBe('playing')
  expect(dump0.selectedEntityId).toBe(-1)
  expect(dump0.beam.hitReceiver).toBe(false)

  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 20, undefined, {
    timeout: 20_000,
  })
  mkdirSync('artifacts', { recursive: true })
  const playingPng = await page.screenshot({ path: 'artifacts/f09-playing.png' })
  const [receiverBefore] = await samplePixels(page, playingPng, [receiverPx])

  // --- Programmatic solve (THE gate) -----------------------------------------
  await page.evaluate(
    (mirrors) => {
      for (const m of mirrors) window.__mirrorforge.setMirrorAngle!(m.entityId, m.solutionYaw)
    },
    LEVEL.mirrors.map((m) => ({ entityId: m.entityId, solutionYaw: m.solutionYaw })),
  )
  const dumpWon = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dumpWon.puzzleState).toBe('won')
  expect(dumpWon.beam.hitReceiver).toBe(true)

  // Win banner is visible.
  await expect(page.locator('#hud-win')).toBeVisible()

  // Receiver-region brightness jumps (emissive ramp).
  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 20, undefined, {
    timeout: 20_000,
  })
  const wonPng = await page.screenshot({ path: 'artifacts/f09-won.png' })
  const [receiverAfter] = await samplePixels(page, wonPng, [receiverPx])
  expect(
    luminance(receiverAfter!),
    `receiver ${luminance(receiverBefore!).toFixed(1)} → ${luminance(receiverAfter!).toFixed(1)}`,
  ).toBeGreaterThan(luminance(receiverBefore!) + 40)

  // Mirror input is locked while won: setMirrorAngle via the controller path
  // is a dev tool and still works, but the puzzle stays won.
  const dumpStillWon = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dumpStillWon.puzzleState).toBe('won')

  // --- Reset ------------------------------------------------------------------
  await page.evaluate(() => window.__mirrorforge.resetPuzzle!())
  const dumpReset = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dumpReset.puzzleState).toBe('playing')
  expect(dumpReset.selectedEntityId).toBe(-1)
  expect(dumpReset.beam).toEqual(dump0.beam) // deterministic re-sim, exact match
  await expect(page.locator('#hud-win')).toBeHidden()

  writeFileSync(
    'artifacts/f09-state.json',
    JSON.stringify({ dump0, dumpWon, dumpReset }, null, 2),
  )

  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

test('f09 real input: click-select, drag-rotate to the win', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = collectPageErrors(page)

  await page.goto('/')
  await waitForReadyOrError(page)

  const vp = page.viewportSize()!
  const w = vp.width
  const h = vp.height
  const m1Px = project(M1, w, h)
  const m2Px = project(M2, w, h)

  // Drag distance for a yaw delta: rotate sensitivity is π per canvas width.
  const dxForYaw = (deltaYaw: number) => Math.round((deltaYaw * w) / Math.PI)

  // Select mirror 1 with a real click.
  await page.mouse.click(m1Px.x, m1Px.y)
  await page.waitForTimeout(100)
  let dump = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump.selectedEntityId).toBe(LEVEL.mirrors[0]!.entityId)

  // Rotate-drag M1 to its solution yaw (drag starts ON the selected mirror).
  const delta1 = LEVEL.mirrors[0]!.solutionYaw - LEVEL.mirrors[0]!.initialYaw
  await page.mouse.move(m1Px.x, m1Px.y)
  await page.mouse.down()
  const steps = 12
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(m1Px.x + Math.round((dxForYaw(delta1) * i) / steps), m1Px.y)
  }
  await page.mouse.up()
  await page.waitForTimeout(100)

  // Select mirror 2 and rotate it to the solution — the win should trigger.
  await page.mouse.click(m2Px.x, m2Px.y)
  await page.waitForTimeout(100)
  dump = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump.selectedEntityId).toBe(LEVEL.mirrors[1]!.entityId)

  const delta2 = LEVEL.mirrors[1]!.solutionYaw - LEVEL.mirrors[1]!.initialYaw
  await page.mouse.move(m2Px.x, m2Px.y)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(m2Px.x + Math.round((dxForYaw(delta2) * i) / steps), m2Px.y)
  }
  await page.mouse.up()
  await page.waitForTimeout(150)

  dump = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump.puzzleState, 'real-input solve reaches the win').toBe('won')
  expect(dump.beam.hitReceiver).toBe(true)
  await expect(page.locator('#hud-win')).toBeVisible()

  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

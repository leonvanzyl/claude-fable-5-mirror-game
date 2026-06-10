import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { buildLevel1 } from '../../src/levels/level1'
import { vec3, type Vec3 } from '../../src/math/vec3'
import { OrbitCamera } from '../../src/scene/OrbitCamera'
import { collectPageErrors, hookSnapshot, samplePixels, waitForReadyOrError } from './utils'

/**
 * THE single source of "done" (Feature 10 R6) — walks the entire demo
 * checklist end to end: boot → fps floor → orbit/zoom → select →
 * programmatic solve → win visuals → reset → presets.
 */

const LEVEL = buildLevel1()
const RECEIVER = vec3(5.95, 1.6, -2.5)

function luminance(rgb: [number, number, number]): number {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
}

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

test('acceptance: the full MirrorForge vertical slice', async ({ page }) => {
  test.setTimeout(180_000)
  const errors = collectPageErrors(page)

  // ① Boot with zero errors.
  await page.goto('/')
  await waitForReadyOrError(page)
  const s0 = await hookSnapshot(page)
  expect(s0.errors, `boot errors: ${s0.errors.join(' | ')}`).toEqual([])
  expect(s0.ready).toBe(true)

  const vp = page.viewportSize()!
  const w = vp.width
  const h = vp.height
  mkdirSync('artifacts', { recursive: true })

  // ② fps floor at the default preset while actively tracing.
  await page.waitForFunction(
    () => window.__mirrorforge.accumFrames >= 5 && window.__mirrorforge.accumFrames < 250,
    undefined,
    { timeout: 15_000 },
  )
  const fpsDefault = await page.evaluate(() => window.__mirrorforge.fps)
  expect(fpsDefault, `default-preset fps ${fpsDefault.toFixed(1)}`).toBeGreaterThanOrEqual(30)

  // ③ Orbit + zoom respond.
  const d0 = await page.evaluate(() => window.__mirrorforge.dump!())
  await page.mouse.move(w / 2, h / 2)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) await page.mouse.move(w / 2 + i * 15, h / 2 + i * 3)
  await page.mouse.up()
  await page.mouse.wheel(0, -400)
  await page.waitForTimeout(150)
  const d1 = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(Math.abs(d1.camera.azimuth - d0.camera.azimuth)).toBeGreaterThan(0.05)
  expect(d1.camera.dist).toBeLessThan(d0.camera.dist)

  // Restore the start pose so projections below stay valid.
  await page.evaluate(() => window.__mirrorforge.resetPuzzle!())
  await page.reload()
  await waitForReadyOrError(page)
  await page.mouse.click(Math.round(w * 0.5), Math.round(h * 0.97)) // dismiss overlay
  await page.waitForTimeout(700)

  // ④ Click-select a mirror.
  const m1Px = project(vec3(0, 1.6, 0.5), w, h)
  await page.mouse.click(m1Px.x, m1Px.y)
  await page.waitForTimeout(100)
  let dump = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump.selectedEntityId).toBe(LEVEL.mirrors[0]!.entityId)
  await page.mouse.click(Math.round(w * 0.5), Math.round(h * 0.97)) // deselect
  await page.waitForTimeout(100)

  // ⑤ Pre-solve gallery shot + receiver baseline.
  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 20, undefined, {
    timeout: 20_000,
  })
  const receiverPx = project(RECEIVER, w, h)
  const playingPng = await page.screenshot({ path: 'artifacts/f10-final-playing.png' })
  const [receiverBefore] = await samplePixels(page, playingPng, [receiverPx])

  // ⑥ Programmatic solve → won + receiver brightness jump.
  await page.evaluate(
    (mirrors) => {
      for (const m of mirrors) window.__mirrorforge.setMirrorAngle!(m.entityId, m.solutionYaw)
    },
    LEVEL.mirrors.map((m) => ({ entityId: m.entityId, solutionYaw: m.solutionYaw })),
  )
  dump = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump.puzzleState).toBe('won')
  expect(dump.beam.hitReceiver).toBe(true)
  await expect(page.locator('#hud-win')).toBeVisible()

  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 20, undefined, {
    timeout: 20_000,
  })
  const wonPng = await page.screenshot({ path: 'artifacts/f10-final-won.png' })
  const [receiverAfter] = await samplePixels(page, wonPng, [receiverPx])
  expect(
    luminance(receiverAfter!),
    `receiver ${luminance(receiverBefore!).toFixed(1)} → ${luminance(receiverAfter!).toFixed(1)}`,
  ).toBeGreaterThan(luminance(receiverBefore!) + 40)

  // readPixels (§5.7): the receiver region is HDR-bright pre-tonemap.
  const hdr = await page.evaluate(
    async (args) => {
      const d = window.__mirrorforge.dump!()
      const tx = Math.floor((args.x / args.w) * d.resolution[0])
      const ty = Math.floor((args.y / args.h) * d.resolution[1])
      const px = await window.__mirrorforge.readPixels!(tx, ty, 1, 1)
      return [px[0] ?? 0, px[1] ?? 0, px[2] ?? 0]
    },
    { x: receiverPx.x, y: receiverPx.y, w, h },
  )
  expect(Math.max(...hdr), 'won receiver is HDR-bright pre-tonemap').toBeGreaterThan(1)

  // ⑦ Reset restores the initial state (camera excluded by design).
  const beamBeforeReset = dump.beam
  await page.evaluate(() => window.__mirrorforge.resetPuzzle!())
  dump = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump.puzzleState).toBe('playing')
  expect(dump.selectedEntityId).toBe(-1)
  expect(dump.beam.hitReceiver).toBe(false)
  expect(dump.beam).not.toEqual(beamBeforeReset)
  await expect(page.locator('#hud-win')).toBeHidden()

  // ⑧ Presets via the real overlay UI: renderScale + resolution + bounces
  // respond; fps stays above the floor at every preset. (On this machine
  // every preset sits at the vsync ceiling, so a fps DELTA between presets
  // is not honestly measurable — resolution/bounce changes are asserted
  // exactly instead.)
  await page.keyboard.press('`')
  await expect(page.locator('#debug-overlay')).toBeVisible()
  await page.screenshot({ path: 'artifacts/f10-final-overlay.png' })

  const presetChecks: { name: string; scale: number; idleBounces: number }[] = [
    { name: 'low', scale: 0.5, idleBounces: 4 },
    { name: 'high', scale: 1.0, idleBounces: 6 },
    { name: 'medium', scale: 0.75, idleBounces: 6 },
  ]
  for (const p of presetChecks) {
    await page.click(`#debug-preset-${p.name}`)
    await page.waitForFunction(
      (expected) => window.__mirrorforge.dump!().renderScale === expected,
      p.scale,
      { timeout: 10_000 },
    )
    // First observe the preset's accumulation RESET (hook.accumFrames only
    // refreshes on the next RAF — a stale pre-click value must not satisfy
    // the next wait), then sample while actively re-tracing.
    await page.waitForFunction(() => window.__mirrorforge.accumFrames <= 1, undefined, {
      timeout: 10_000,
    })
    await page.waitForFunction(
      () => window.__mirrorforge.accumFrames >= 5 && window.__mirrorforge.accumFrames < 250,
      undefined,
      { timeout: 15_000 },
    )
    const pd = await page.evaluate(() => window.__mirrorforge.dump!())
    expect(pd.resolution[0]).toBe(Math.round(w * p.scale))
    expect(pd.bounces, `idle bounces at ${p.name}`).toBe(p.idleBounces)
    const fps = await page.evaluate(() => window.__mirrorforge.fps)
    expect(fps, `${p.name}-preset fps ${fps.toFixed(1)}`).toBeGreaterThanOrEqual(30)
  }
  await page.keyboard.press('`')

  // ⑨ Zero errors across the whole run.
  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])

  writeFileSync(
    'artifacts/f10-state.json',
    JSON.stringify({ fpsDefault, finalDump: dump }, null, 2),
  )
})

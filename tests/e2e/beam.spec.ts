import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { simulateBeam } from '../../src/game/BeamSimulator'
import { buildLevel1 } from '../../src/levels/level1'
import { vec3, type Vec3 } from '../../src/math/vec3'
import { OrbitCamera } from '../../src/scene/OrbitCamera'
import { collectPageErrors, hookSnapshot, samplePixels, waitForReadyOrError } from './utils'

const LEVEL = buildLevel1()
const EXPECTED = simulateBeam(
  { prims: LEVEL.scene.primitives(), flags: LEVEL.scene.entities.map((e) => e.flags) },
  LEVEL.emitter.origin,
  LEVEL.emitter.dir,
)

function luminance(rgb: [number, number, number]): number {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
}

/** Project a world point to canvas pixels with the level's start camera. */
function projectToCanvas(p: Vec3, w: number, h: number): { x: number; y: number } {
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
  const ndcX = cx / (cz * cam.tanHalfFov * cam.aspect)
  const ndcY = cy / (cz * cam.tanHalfFov)
  return {
    x: Math.round(((ndcX + 1) / 2) * w),
    y: Math.round(((1 - ndcY) / 2) * h),
  }
}

test('f08 beam: deterministic path, brightest-in-row glow, no ghosts', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = collectPageErrors(page)

  await page.goto('/')
  await waitForReadyOrError(page)
  const s0 = await hookSnapshot(page)
  expect(s0.errors, s0.errors.join(' | ')).toEqual([])

  const vp = page.viewportSize()!
  const w = vp.width
  const h = vp.height

  // dump().beam matches the CPU-simulated initial path (±1e-3) and misses.
  const dump0 = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump0.beam.hitReceiver).toBe(false)
  expect(dump0.beam.segments.length).toBe(EXPECTED.segments.length)
  for (let i = 0; i < EXPECTED.segments.length; i++) {
    const [ea, eb] = EXPECTED.segments[i]!
    const [da, db] = dump0.beam.segments[i]!
    const pairs: [Vec3, [number, number, number] | undefined][] = [
      [ea, da],
      [eb, db],
    ]
    for (const [expVec, dumpVec] of pairs) {
      expect(dumpVec).toBeDefined()
      expect(Math.abs(dumpVec![0] - expVec.x)).toBeLessThan(1e-3)
      expect(Math.abs(dumpVec![1] - expVec.y)).toBeLessThan(1e-3)
      expect(Math.abs(dumpVec![2] - expVec.z)).toBeLessThan(1e-3)
    }
  }

  // No per-frame re-sim: the dump is stable across frames.
  const f0 = (await hookSnapshot(page)).frameCount
  await page.waitForTimeout(400)
  const dump1 = await page.evaluate(() => window.__mirrorforge.dump!())
  expect((await hookSnapshot(page)).frameCount).toBeGreaterThan(f0)
  expect(dump1.beam).toEqual(dump0.beam)

  // Let accumulation refine, then capture the money shot.
  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 30, undefined, {
    timeout: 20_000,
  })
  mkdirSync('artifacts', { recursive: true })
  const png = await page.screenshot({ path: 'artifacts/f08-beam.png' })
  writeFileSync('artifacts/f08-state.json', JSON.stringify(dump0, null, 2))

  // Structural probe: the first segment's midpoint is (near-)brightest in
  // its pixel row.
  const [a0, b0] = EXPECTED.segments[0]!
  const mid = projectToCanvas(
    vec3((a0.x + b0.x) / 2, (a0.y + b0.y) / 2, (a0.z + b0.z) / 2),
    w,
    h,
  )
  const rowPoints = Array.from({ length: w }, (_, x) => ({ x, y: mid.y }))
  const rowSamples = await samplePixels(page, png, rowPoints)
  const midLum = luminance(rowSamples[mid.x]!)
  const rowMax = Math.max(...rowSamples.map(luminance))
  expect(midLum, `beam midpoint ${midLum.toFixed(1)} vs row max ${rowMax.toFixed(1)}`).toBeGreaterThanOrEqual(
    rowMax - 6,
  )

  // Ghost-beam regression: rotate M1 to the solution → the old second
  // segment must fully fade once accumulation resets and reconverges.
  const oldSecond = dump0.beam.segments[1]!
  const osA = oldSecond[0]!
  const osB = oldSecond[1]!
  const oldSecondMid = projectToCanvas(
    vec3((osA[0] + osB[0]) / 2, (osA[1] + osB[1]) / 2, (osA[2] + osB[2]) / 2),
    w,
    h,
  )
  const [beforeRgb] = await samplePixels(page, png, [oldSecondMid])
  const beforeLum = luminance(beforeRgb!)

  await page.evaluate(
    (args) => window.__mirrorforge.setMirrorAngle!(args.id, args.yaw),
    { id: LEVEL.mirrors[0]!.entityId, yaw: LEVEL.mirrors[0]!.solutionYaw },
  )
  const dump2 = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump2.beam).not.toEqual(dump0.beam)

  await page.waitForFunction(() => window.__mirrorforge.accumFrames >= 30, undefined, {
    timeout: 20_000,
  })
  const png2 = await page.screenshot()
  const [afterRgb] = await samplePixels(page, png2, [oldSecondMid])
  const afterLum = luminance(afterRgb!)
  expect(
    afterLum,
    `ghost check: old path ${beforeLum.toFixed(1)} → ${afterLum.toFixed(1)}`,
  ).toBeLessThan(beforeLum * 0.75)

  // Both mirrors at solution: the beam reaches the receiver (F09 preview).
  await page.evaluate(
    (args) => window.__mirrorforge.setMirrorAngle!(args.id, args.yaw),
    { id: LEVEL.mirrors[1]!.entityId, yaw: LEVEL.mirrors[1]!.solutionYaw },
  )
  const dump3 = await page.evaluate(() => window.__mirrorforge.dump!())
  expect(dump3.beam.hitReceiver).toBe(true)
  expect(dump3.beam.segments.length).toBe(3)

  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

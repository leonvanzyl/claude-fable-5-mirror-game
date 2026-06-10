import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { nearestHit, type Primitive } from '../../src/core/intersect'
import { buildDevChamber, DEV_CAMERA } from '../../src/levels/devChamber'
import { add, scale, vec3, type Vec3 } from '../../src/math/vec3'
import { basisFromLookAt, primaryRay } from '../../src/scene/cameraBasis'
import { collectPageErrors, hookSnapshot, samplePixels, waitForReadyOrError } from './utils'

// CPU replica of the live scene — built from the SAME modules the app uses
// (no drift-prone duplication).
const SCENE: Primitive[] = buildDevChamber().primitives()
// Mirrors the sky constants in src/shaders/trace.wgsl (F06 dim interior sky).
const SKY_HORIZON = vec3(0.2, 0.19, 0.18)
const SKY_ZENITH = vec3(0.05, 0.09, 0.17)

// The GPU traces at renderScale × canvas resolution and the blit
// nearest-upscales: canvas pixel (cx,cy) displays trace texel
// floor((c + 0.5) · traceDim / canvasDim). The CPU probes must trace the
// EXACT texel ray the GPU shot — correct by design, not by tolerance
// (F05 review finding).
let traceDims = { w: 0, h: 0 }

function canvasToTexel(cx: number, cy: number, w: number, h: number): { x: number; y: number } {
  return {
    x: Math.min(traceDims.w - 1, Math.floor(((cx + 0.5) * traceDims.w) / w)),
    y: Math.min(traceDims.h - 1, Math.floor(((cy + 0.5) * traceDims.h) / h)),
  }
}

function cpuTrace(px: number, py: number, w: number, h: number) {
  const cam = basisFromLookAt(
    DEV_CAMERA.position,
    DEV_CAMERA.target,
    DEV_CAMERA.fovY,
    traceDims.w / traceDims.h,
  )
  const t = canvasToTexel(px, py, w, h)
  const ray = primaryRay(cam, t.x, t.y, traceDims.w, traceDims.h)
  return { ray, hit: nearestHit(ray, SCENE) }
}

/** Expected display color (0-255) for a pixel, normals render mode. */
function expectedPixel(px: number, py: number, w: number, h: number): [number, number, number] {
  const { ray, hit } = cpuTrace(px, py, w, h)
  let color: Vec3
  if (hit) {
    color = add(scale(hit.normal, 0.5), vec3(0.5, 0.5, 0.5))
  } else {
    const t = Math.min(Math.max(ray.dir.y, 0), 1)
    color = add(scale(SKY_HORIZON, 1 - t), scale(SKY_ZENITH, t))
  }
  return [Math.round(color.x * 255), Math.round(color.y * 255), Math.round(color.z * 255)]
}

/**
 * Pick probe pixels deep inside object interiors: a pixel qualifies when its
 * 4 neighbors at ±4px CPU-trace to the same primitive (or all miss) — keeps
 * probes off silhouette edges where f32/f64 legitimately disagree.
 */
function pickInteriorProbes(w: number, h: number, count: number): { x: number; y: number }[] {
  const probes: { x: number; y: number }[] = []
  const usesPerPrim = new Map<number, number>()
  outer: for (let gy = 1; gy < 10; gy++) {
    for (let gx = 1; gx < 10; gx++) {
      const x = Math.round((w * gx) / 10)
      const y = Math.round((h * gy) / 10)
      const ids = [
        [0, 0],
        [4, 0],
        [-4, 0],
        [0, 4],
        [0, -4],
      ].map(([dx, dy]) => {
        const hit = cpuTrace(x + dx!, y + dy!, w, h).hit
        return hit ? hit.primIndex : -1
      })
      if (ids.every((id) => id === ids[0])) {
        const id = ids[0]!
        // Prefer variety: at most 2 probes per primitive (sky = -1 included).
        const uses = usesPerPrim.get(id) ?? 0
        if (uses < 2) {
          probes.push({ x, y })
          usesPerPrim.set(id, uses + 1)
        }
        if (probes.length >= count) break outer
      }
    }
  }
  return probes
}

test('f03/f04 image: GPU pixels match the CPU trace; y-orientation correct', async ({ page }) => {
  const errors = collectPageErrors(page)

  await page.goto('/?scene=dev')
  await waitForReadyOrError(page)

  const s0 = await hookSnapshot(page)
  expect(s0.errors, `boot reported errors: ${s0.errors.join(' | ')}`).toEqual([])
  expect(s0.ready).toBe(true)

  // This spec validates the normals view explicitly (the default render
  // mode becomes beauty once lighting lands).
  await page.evaluate(() => window.__mirrorforge.setRenderMode!(1))

  // Trace-target dims for the texel-exact CPU probes.
  const dump = await page.evaluate(() => window.__mirrorforge.dump!())
  traceDims = { w: dump.resolution[0], h: dump.resolution[1] }
  expect(traceDims.w).toBeGreaterThan(0)

  await page.waitForTimeout(300)
  mkdirSync('artifacts', { recursive: true })
  const png = await page.screenshot({ path: 'artifacts/f03-first-image.png' })
  const state = await hookSnapshot(page)
  writeFileSync('artifacts/f03-state.json', JSON.stringify(state, null, 2))

  // NOTE: probe math assumes deviceScaleFactor = 1 (Playwright default) so
  // viewport px == canvas px == screenshot px. Revisit if DPR ever changes.
  const vp = page.viewportSize()
  expect(vp).not.toBeNull()
  const w = vp!.width
  const h = vp!.height

  const probePoints = pickInteriorProbes(w, h, 8)
  expect(probePoints.length, 'should find interior probe pixels').toBeGreaterThanOrEqual(5)
  const sampled = await samplePixels(page, png, probePoints)

  const TOL = 14 // per-channel 0-255; covers f32-vs-f64 + 8-bit quantization
  for (let i = 0; i < probePoints.length; i++) {
    const pt = probePoints[i]!
    const actual = sampled[i]!
    const expected = expectedPixel(pt.x, pt.y, w, h)
    for (let ch = 0; ch < 3; ch++) {
      expect(
        Math.abs(actual[ch]! - expected[ch]!),
        `pixel (${pt.x},${pt.y}) ch${ch}: gpu=${actual.join(',')} cpu=${expected.join(',')}`,
      ).toBeLessThanOrEqual(TOL)
    }
  }

  // Structural y-flip hard fail (independent of CPU trace): bottom-center is
  // the floor plane (normal +Y → green-dominant), top-center is sky
  // (blue-dominant). A vertical flip fails both.
  const flipProbes = await samplePixels(page, png, [
    { x: Math.round(w * 0.5), y: Math.round(h * 0.95) },
    { x: Math.round(w * 0.5), y: Math.round(h * 0.03) },
  ])
  const ground = flipProbes[0]!
  const sky = flipProbes[1]!
  expect(ground[1], 'y-flip check: bottom must be floor (green)').toBeGreaterThan(200)
  expect(ground[1]).toBeGreaterThan(ground[2])
  expect(sky[2], 'y-flip check: top must be sky (blue)').toBeGreaterThan(sky[1])

  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

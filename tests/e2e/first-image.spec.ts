import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { nearestHit, type Primitive } from '../../src/core/intersect'
import { makeRay } from '../../src/core/ray'
import { basisFromLookAt, F03_CAMERA } from '../../src/scene/cameraBasis'
import { add, normalize, scale, vec3, type Vec3 } from '../../src/math/vec3'
import { collectPageErrors, hookSnapshot, samplePixels, waitForReadyOrError } from './utils'

// CPU replica of the hardcoded WGSL scene (src/shaders/trace.wgsl) — the
// probe expectations below are traced with the proven F02 kernel.
const SCENE: Primitive[] = [
  { kind: 'plane', normal: vec3(0, 1, 0), d: 0 },
  { kind: 'sphere', center: vec3(-1.6, 1.0, 0.0), radius: 1.0 },
  { kind: 'sphere', center: vec3(0.4, 0.5, 1.2), radius: 0.5 },
  { kind: 'sphere', center: vec3(1.7, 1.9, -1.4), radius: 0.85 },
]
const SKY_HORIZON = vec3(0.92, 0.88, 0.82)
const SKY_ZENITH = vec3(0.25, 0.45, 0.85)

/** CPU trace of one pixel, returning the expected display color (0-255). */
function expectedPixel(px: number, py: number, w: number, h: number): [number, number, number] {
  const cam = basisFromLookAt(F03_CAMERA.position, F03_CAMERA.target, F03_CAMERA.fovY, w / h)
  const ndcX = (2 * (px + 0.5)) / w - 1
  const ndcY = 1 - (2 * (py + 0.5)) / h // the fixed y-flip convention
  const dir = normalize(
    add(
      add(cam.forward, scale(cam.right, ndcX * cam.tanHalfFov * cam.aspect)),
      scale(cam.up, ndcY * cam.tanHalfFov),
    ),
  )
  const hit = nearestHit(makeRay(cam.position, dir), SCENE)
  let color: Vec3
  if (hit) {
    color = add(scale(hit.normal, 0.5), vec3(0.5, 0.5, 0.5))
  } else {
    const t = Math.min(Math.max(dir.y, 0), 1)
    color = add(scale(SKY_HORIZON, 1 - t), scale(SKY_ZENITH, t))
  }
  return [Math.round(color.x * 255), Math.round(color.y * 255), Math.round(color.z * 255)]
}

test('f03 first image: traced spheres, sky, and y-orientation are correct', async ({ page }) => {
  const errors = collectPageErrors(page)

  await page.goto('/')
  await waitForReadyOrError(page)

  const s0 = await hookSnapshot(page)
  expect(s0.errors, `boot reported errors: ${s0.errors.join(' | ')}`).toEqual([])
  expect(s0.ready).toBe(true)

  // Let a few frames present, then capture.
  await page.waitForTimeout(300)
  mkdirSync('artifacts', { recursive: true })
  const png = await page.screenshot({ path: 'artifacts/f03-first-image.png' })
  const state = await hookSnapshot(page)
  writeFileSync('artifacts/f03-state.json', JSON.stringify(state, null, 2))

  const vp = page.viewportSize()
  expect(vp).not.toBeNull()
  const w = vp!.width
  const h = vp!.height

  // Probe points: sphere-A center (projected), ground, sky, plus the
  // up/down pair that hard-fails on a y-flip.
  // Sphere A center (-1.6, 1, 0) projects left-of-center, mid-height.
  // Rather than reproject, probe a bundle of pixels and compare each against
  // the CPU trace — exact screen mapping is implicitly validated.
  const probePoints = [
    { x: Math.round(w * 0.32), y: Math.round(h * 0.45) }, // sphere A region
    { x: Math.round(w * 0.5), y: Math.round(h * 0.88) }, // ground (bottom)
    { x: Math.round(w * 0.5), y: Math.round(h * 0.06) }, // sky (top)
    { x: Math.round(w * 0.536), y: Math.round(h * 0.6) }, // sphere B center region
  ]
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

  // Structural assertions (independent of the CPU trace):
  // bottom-center is the ground plane — normal +Y → rgb ≈ (128, 255, 128).
  const ground = sampled[1]!
  expect(ground[1], 'ground pixel should be green-dominant (normal +Y)').toBeGreaterThan(200)
  expect(Math.abs(ground[0] - 128)).toBeLessThanOrEqual(20)
  expect(Math.abs(ground[2] - 128)).toBeLessThanOrEqual(20)

  // top-center is sky — blue-dominant gradient.
  const sky = sampled[2]!
  expect(sky[2], 'sky pixel should be blue-dominant').toBeGreaterThan(sky[0] + 20)

  // Y-flip hard fail: if the image were flipped, the "ground" probe would be
  // sky (blue > green) and the "sky" probe would be ground (green > blue).
  expect(ground[1], 'y-flip check: bottom must be ground').toBeGreaterThan(ground[2])
  expect(sky[2], 'y-flip check: top must be sky').toBeGreaterThan(sky[1])

  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

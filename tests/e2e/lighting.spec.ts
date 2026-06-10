import { expect, test } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { EPS_OFFSET, EPS_T } from '../../src/core/constants'
import { nearestHit } from '../../src/core/intersect'
import { makeRay } from '../../src/core/ray'
import { buildDevChamber, DEV_CAMERA } from '../../src/levels/devChamber'
import { add, length, scale, sub, vec3 } from '../../src/math/vec3'
import { basisFromLookAt, primaryRay } from '../../src/scene/cameraBasis'
import { collectPageErrors, diffRatio, hookSnapshot, samplePixels, waitForReadyOrError } from './utils'

const SCENE_OBJ = buildDevChamber()
const SCENE = SCENE_OBJ.primitives()
// The key-light panel is the only emissive entity.
const LIGHT_INDEX = SCENE_OBJ.entities.findIndex(
  (e) => (SCENE_OBJ.materials[e.materialIdx]?.emissiveStrength ?? 0) > 0,
)
const LIGHT_CENTER = vec3(3.0, 4.5, 2.5) // panel position in devChamber

function luminance(rgb: [number, number, number]): number {
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
}

interface FloorProbe {
  x: number
  y: number
  shadowed: boolean
  /** CPU-predicted unshadowed direct intensity ndotl/d² (probe ranking). */
  predicted: number
}

test('f06 lighting: shadows, emissive panel, albedo & direct modes', async ({ page }) => {
  const errors = collectPageErrors(page)

  await page.goto('/?scene=dev')
  await waitForReadyOrError(page)
  const s0 = await hookSnapshot(page)
  expect(s0.errors, s0.errors.join(' | ')).toEqual([])

  const vp = page.viewportSize()!
  const w = vp.width
  const h = vp.height
  const dump = await page.evaluate(() => window.__mirrorforge.dump!())
  const tw = dump.resolution[0]
  const th = dump.resolution[1]
  expect(dump.materialCount).toBeGreaterThan(5)
  expect(LIGHT_INDEX).toBeGreaterThanOrEqual(0)

  const cam = basisFromLookAt(DEV_CAMERA.position, DEV_CAMERA.target, DEV_CAMERA.fovY, tw / th)

  /** CPU classification of a canvas pixel: floor hit + shadow test. */
  const classify = (cx: number, cy: number): FloorProbe | null => {
    const tx = Math.min(tw - 1, Math.floor(((cx + 0.5) * tw) / w))
    const ty = Math.min(th - 1, Math.floor(((cy + 0.5) * th) / h))
    const ray = primaryRay(cam, tx, ty, tw, th)
    const hit = nearestHit(ray, SCENE)
    if (!hit || hit.primIndex !== 0) return null // floor only
    const toLight = sub(LIGHT_CENTER, hit.point)
    const d = length(toLight)
    const ndotl = Math.max(0, toLight.y / d) // floor normal is +Y
    const shadowRay = makeRay(add(hit.point, scale(hit.normal, EPS_OFFSET)), toLight)
    // tMax short of the light surface — deliberately MORE conservative than
    // the GPU (2× vs 1× EPS_OFFSET): classification can only err toward
    // "shadowed", never produce a false lit probe.
    const occluder = nearestHit(shadowRay, SCENE, EPS_T, d - 2 * EPS_OFFSET)
    return { x: cx, y: cy, shadowed: occluder !== null, predicted: ndotl / (d * d) }
  }

  // Scan for floor pixels whose 5-point neighborhood agrees on the
  // classification. Among lit candidates keep the BRIGHTEST predicted one —
  // the first found may be a barely-lit far corner.
  let litProbe: FloorProbe | null = null
  let shadowProbe: FloorProbe | null = null
  for (let gy = 2; gy < 40; gy++) {
    for (let gx = 2; gx < 40; gx++) {
      const cx = Math.round((w * gx) / 42)
      const cy = Math.round((h * gy) / 42)
      const probes = [
        [0, 0],
        [6, 0],
        [-6, 0],
        [0, 6],
        [0, -6],
      ].map(([dx, dy]) => classify(cx + dx!, cy + dy!))
      if (probes.some((p) => p === null)) continue
      const allShadowed = probes.every((p) => p!.shadowed)
      const allLit = probes.every((p) => !p!.shadowed)
      if (allShadowed && !shadowProbe) shadowProbe = probes[0]!
      if (allLit && (!litProbe || probes[0]!.predicted > litProbe.predicted)) {
        litProbe = probes[0]!
      }
    }
  }
  expect(litProbe, 'found a lit floor region').not.toBeNull()
  expect(shadowProbe, 'found a shadowed floor region').not.toBeNull()

  // Emissive panel interior pixel (CPU-located).
  let panelPx: { x: number; y: number } | null = null
  outer2: for (let gy = 1; gy < 40; gy++) {
    for (let gx = 1; gx < 40; gx++) {
      const cx = Math.round((w * gx) / 42)
      const cy = Math.round((h * gy) / 42)
      const ids = [
        [0, 0],
        [5, 0],
        [-5, 0],
        [0, 5],
        [0, -5],
      ].map(([dx, dy]) => {
        const tx = Math.min(tw - 1, Math.floor(((cx + dx! + 0.5) * tw) / w))
        const ty = Math.min(th - 1, Math.floor(((cy + dy! + 0.5) * th) / h))
        const hit = nearestHit(primaryRay(cam, tx, ty, tw, th), SCENE)
        return hit ? hit.primIndex : -1
      })
      if (ids.every((id) => id === LIGHT_INDEX)) {
        panelPx = { x: cx, y: cy }
        break outer2
      }
    }
  }
  expect(panelPx, 'emissive panel visible from the default camera').not.toBeNull()

  // --- Beauty mode assertions -----------------------------------------------
  await page.waitForTimeout(200)
  mkdirSync('artifacts', { recursive: true })
  const beautyPng = await page.screenshot({ path: 'artifacts/f06-lit-chamber.png' })
  writeFileSync('artifacts/f06-state.json', JSON.stringify(dump, null, 2))

  const [litRgb, shadowRgb, panelRgb] = await samplePixels(page, beautyPng, [
    { x: litProbe!.x, y: litProbe!.y },
    { x: shadowProbe!.x, y: shadowProbe!.y },
    panelPx!,
  ])

  const litLum = luminance(litRgb!)
  const shadowLum = luminance(shadowRgb!)
  expect(litLum, 'lit floor must be meaningfully bright').toBeGreaterThan(40)
  expect(
    shadowLum,
    `shadow ${shadowLum.toFixed(1)} vs lit ${litLum.toFixed(1)}`,
  ).toBeLessThan(0.6 * litLum)

  // Emissive panel near-saturated.
  expect(panelRgb![0], 'panel R').toBeGreaterThan(220)
  expect(panelRgb![1], 'panel G').toBeGreaterThan(220)

  // --- Albedo mode: flat unshaded colors -------------------------------------
  await page.evaluate(() => window.__mirrorforge.setRenderMode!(4))
  await page.waitForTimeout(150)
  const albedoPng = await page.screenshot()
  const [albA, albB] = await samplePixels(page, albedoPng, [
    { x: litProbe!.x, y: litProbe!.y },
    { x: shadowProbe!.x, y: shadowProbe!.y },
  ])
  // Both are floor: identical flat albedo regardless of lighting.
  for (let ch = 0; ch < 3; ch++) {
    expect(Math.abs(albA![ch]! - albB![ch]!), 'albedo is flat across the floor').toBeLessThanOrEqual(2)
  }
  // Floor albedo 0.55 → ~140 raw (debug modes skip tonemap/gamma).
  expect(Math.abs(albA![0]! - Math.round(0.55 * 255))).toBeLessThanOrEqual(6)

  // --- Direct mode: visibly different from beauty and albedo ----------------
  await page.evaluate(() => window.__mirrorforge.setRenderMode!(5))
  await page.waitForTimeout(150)
  const directPng = await page.screenshot()
  expect(await diffRatio(page, beautyPng, directPng)).toBeGreaterThan(0.05)
  expect(await diffRatio(page, albedoPng, directPng)).toBeGreaterThan(0.05)
  // Direct mode: the shadowed floor pixel receives ZERO direct light.
  const [directShadow] = await samplePixels(page, directPng, [
    { x: shadowProbe!.x, y: shadowProbe!.y },
  ])
  expect(luminance(directShadow!), 'shadowed pixel has no direct light').toBeLessThan(8)

  // Restore beauty.
  await page.evaluate(() => window.__mirrorforge.setRenderMode!(0))

  const s1 = await hookSnapshot(page)
  expect(s1.errors).toEqual([])
  expect(errors.consoleErrors, errors.consoleErrors.join(' | ')).toEqual([])
  expect(errors.pageErrors, errors.pageErrors.join(' | ')).toEqual([])
})

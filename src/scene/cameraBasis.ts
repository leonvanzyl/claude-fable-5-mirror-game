/**
 * Camera basis math — pure module (no WGSL/GPU imports) so Playwright specs
 * can import it for CPU-side probe tracing.
 */
import type { Ray } from '../core/ray'
import type { CameraBasis } from '../gpu/layout'
import { add, cross, normalize, scale, sub, vec3, type Vec3 } from '../math/vec3'

/** Camera basis from position + target (REQUIREMENTS §6). */
export function basisFromLookAt(
  position: Vec3,
  target: Vec3,
  fovYRadians: number,
  aspect: number,
): CameraBasis {
  const forward = normalize(sub(target, position))
  const right = normalize(cross(forward, vec3(0, 1, 0)))
  const up = cross(right, forward)
  return { position, right, up, forward, tanHalfFov: Math.tan(fovYRadians / 2), aspect }
}

// Fixed F03 camera — also replicated by tests/e2e/first-image.spec.ts.
export const F03_CAMERA = {
  position: vec3(0, 1.7, 6.5),
  target: vec3(0, 1, 0),
  fovY: Math.PI / 3,
}

/**
 * Primary camera ray for pixel (px, py) — THE ray-gen formula (REQUIREMENTS
 * §6), identical to cameraRay() in common.wgsl including the fixed y-flip
 * convention ndcY = 1 − 2(py + 0.5)/h. Used by the parity harness, e2e
 * probes, and picking (F09).
 */
export function primaryRay(cam: CameraBasis, px: number, py: number, w: number, h: number): Ray {
  const ndcX = (2 * (px + 0.5)) / w - 1
  const ndcY = 1 - (2 * (py + 0.5)) / h
  const dir = normalize(
    add(
      add(cam.forward, scale(cam.right, ndcX * cam.tanHalfFov * cam.aspect)),
      scale(cam.up, ndcY * cam.tanHalfFov),
    ),
  )
  return { origin: cam.position, dir }
}

/**
 * Camera basis math — pure module (no WGSL/GPU imports) so Playwright specs
 * can import it for CPU-side probe tracing.
 */
import type { CameraBasis } from '../gpu/layout'
import { cross, normalize, sub, vec3, type Vec3 } from '../math/vec3'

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

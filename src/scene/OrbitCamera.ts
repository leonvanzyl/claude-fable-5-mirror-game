/**
 * Orbit "diorama" camera: spherical coordinates around a target.
 * Convention (matches dump() and the F04 fixed camera):
 *   offset = position − target
 *          = dist · (cos(el)·sin(az), sin(el), cos(el)·cos(az))
 * so azimuth 0 looks from +Z toward the target, azimuth π/2 from +X.
 *
 * `version` is the cameraVersion dirty counter consumed by the Feature 07
 * accumulator — bumped on ANY pose change.
 */
import { clamp, degToRad } from '../math/scalar'
import { add, vec3, type Vec3 } from '../math/vec3'
import type { CameraBasis } from '../gpu/layout'
import { basisFromLookAt } from './cameraBasis'

export interface OrbitLimits {
  minDistance: number
  maxDistance: number
  /** Elevation clamp ±maxElevation avoids basis degeneracy at the poles. */
  maxElevation: number
}

export const DEFAULT_LIMITS: OrbitLimits = {
  minDistance: 2,
  maxDistance: 30,
  maxElevation: degToRad(85),
}

export class OrbitCamera {
  version = 1

  constructor(
    public azimuth: number,
    public elevation: number,
    public distance: number,
    public target: Vec3 = vec3(0, 0, 0),
    public fovY: number = Math.PI / 3,
    readonly limits: OrbitLimits = DEFAULT_LIMITS,
  ) {
    this.elevation = clamp(elevation, -limits.maxElevation, limits.maxElevation)
    this.distance = clamp(distance, limits.minDistance, limits.maxDistance)
  }

  /** Drag deltas in radians. Bumps version only when the pose changed. */
  orbit(dAzimuth: number, dElevation: number): void {
    const az = this.azimuth + dAzimuth
    const el = clamp(
      this.elevation + dElevation,
      -this.limits.maxElevation,
      this.limits.maxElevation,
    )
    if (az !== this.azimuth || el !== this.elevation) {
      this.azimuth = az
      this.elevation = el
      this.version++
    }
  }

  /** factor > 1 zooms out, < 1 zooms in. */
  zoom(factor: number): void {
    const d = clamp(this.distance * factor, this.limits.minDistance, this.limits.maxDistance)
    if (d !== this.distance) {
      this.distance = d
      this.version++
    }
  }

  position(): Vec3 {
    const cosEl = Math.cos(this.elevation)
    return add(
      this.target,
      vec3(
        this.distance * cosEl * Math.sin(this.azimuth),
        this.distance * Math.sin(this.elevation),
        this.distance * cosEl * Math.cos(this.azimuth),
      ),
    )
  }

  basis(aspect: number): CameraBasis {
    return basisFromLookAt(this.position(), this.target, this.fovY, aspect)
  }
}

/** Build an OrbitCamera matching a lookAt pose (azimuth/elevation derived). */
export function orbitFromLookAt(
  position: Vec3,
  target: Vec3,
  fovY: number,
  limits: OrbitLimits = DEFAULT_LIMITS,
): OrbitCamera {
  const dx = position.x - target.x
  const dy = position.y - target.y
  const dz = position.z - target.z
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
  const azimuth = Math.atan2(dx, dz)
  const elevation = Math.asin(dy / dist)
  return new OrbitCamera(azimuth, elevation, dist, target, fovY, limits)
}

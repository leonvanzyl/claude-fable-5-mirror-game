/**
 * CPU ray-intersection kernel — THE SOURCE OF TRUTH for all intersection
 * math. The WGSL intersection block in src/shaders/ is a transliteration of
 * this file; the two are a PAIR (REQUIREMENTS §5.4): any edit here requires
 * the matching WGSL edit in the same change + a parity-spec re-run.
 *
 * Conventions enforced here, once:
 *  - hits are accepted when t > tMin (= EPS_T) and t <= tMax
 *  - returned normals are unit length and flipped so dot(N, ray.dir) < 0
 *    (tangential grazing hits may have dot == 0)
 *  - code is straight-line arithmetic, WGSL-portable function-for-function
 *
 * Pure module: no DOM/GPU/WGSL imports (REQUIREMENTS §4).
 */
import type { Quat } from '../math/quat'
import { quatRotate, quatRotateInv } from '../math/quat'
import type { Vec3 } from '../math/vec3'
import { add, dot, negate, scale, sub } from '../math/vec3'
import { EPS_T, MAX_RAY_DIST } from './constants'
import type { Ray } from './ray'
import { rayAt } from './ray'

// --- Primitive descriptors -------------------------------------------------

/** Infinite plane: dot(normal, P) = d, normal unit length. */
export interface PlanePrim {
  kind: 'plane'
  normal: Vec3
  d: number
}

export interface SpherePrim {
  kind: 'sphere'
  center: Vec3
  radius: number
}

/** Axis-aligned box (world-space min/max corners). */
export interface BoxPrim {
  kind: 'box'
  min: Vec3
  max: Vec3
}

/**
 * Finite rectangle. Local space: lies in the XY plane, normal +Z, extents
 * ±halfX along local X and ±halfY along local Y. rotation maps local→world.
 */
export interface QuadPrim {
  kind: 'quad'
  center: Vec3
  rotation: Quat
  halfX: number
  halfY: number
}

/** Finite disc. Same local-space convention as quad: XY plane, normal +Z. */
export interface DiscPrim {
  kind: 'disc'
  center: Vec3
  rotation: Quat
  radius: number
}

/** Capsule: segment a→b swept by a sphere of the given radius. */
export interface CapsulePrim {
  kind: 'capsule'
  a: Vec3
  b: Vec3
  radius: number
}

export type Primitive = PlanePrim | SpherePrim | BoxPrim | QuadPrim | DiscPrim | CapsulePrim

// --- Hit -------------------------------------------------------------------

export interface Hit {
  t: number
  point: Vec3
  /** Unit normal, flipped so dot(normal, ray.dir) < 0 (== 0 only on grazes). */
  normal: Vec3
  /** Index into the prims array for nearestHit; -1 for single-prim queries. */
  primIndex: number
}

/** Build the Hit, enforcing the normal-flip convention in ONE place. */
function finalizeHit(ray: Ray, t: number, outwardNormal: Vec3): Hit {
  const n = dot(outwardNormal, ray.dir) > 0 ? negate(outwardNormal) : outwardNormal
  return { t, point: rayAt(ray, t), normal: n, primIndex: -1 }
}

/** NaN-suppressing min/max (NaN loses) for the inf-safe slab method. */
function minSafe(a: number, b: number): number {
  return a < b ? a : b
}
function maxSafe(a: number, b: number): number {
  return a > b ? a : b
}

// --- Per-primitive intersections --------------------------------------------

export function intersectPlane(ray: Ray, prim: PlanePrim, tMin: number, tMax: number): Hit | null {
  const denom = dot(prim.normal, ray.dir)
  if (denom === 0) return null
  const t = (prim.d - dot(prim.normal, ray.origin)) / denom
  if (t <= tMin || t > tMax) return null
  return finalizeHit(ray, t, prim.normal)
}

/**
 * Numerically stable quadratic roots for |O + tD − C|² = r² (D unit).
 * Solves t² + 2bt + c = 0 via q = −(b + sign(b)·√disc); roots q and c/q —
 * avoids catastrophic cancellation when b ≈ √disc. Returns [tNear, tFar].
 */
function sphereRoots(ray: Ray, center: Vec3, radius: number): [number, number] | null {
  const oc = sub(ray.origin, center)
  const b = dot(oc, ray.dir)
  const c = dot(oc, oc) - radius * radius
  const disc = b * b - c
  if (disc < 0) return null
  const sq = Math.sqrt(disc)
  const q = b > 0 ? -(b + sq) : -(b - sq)
  if (q === 0) return [0, 0]
  const t0 = q
  const t1 = c / q
  return t0 < t1 ? [t0, t1] : [t1, t0]
}

export function intersectSphere(
  ray: Ray,
  prim: SpherePrim,
  tMin: number,
  tMax: number,
): Hit | null {
  const roots = sphereRoots(ray, prim.center, prim.radius)
  if (!roots) return null
  const [t0, t1] = roots
  const t = t0 > tMin && t0 <= tMax ? t0 : t1 > tMin && t1 <= tMax ? t1 : null
  if (t === null) return null
  const outward = scale(sub(rayAt(ray, t), prim.center), 1 / prim.radius)
  return finalizeHit(ray, t, outward)
}

/**
 * Robust slab method (inf-safe min/max form — correct for exactly
 * axis-aligned rays, where 1/0 = ±Infinity and 0·Infinity NaNs are
 * suppressed by minSafe/maxSafe).
 */
export function intersectBox(ray: Ray, prim: BoxPrim, tMin: number, tMax: number): Hit | null {
  const o = ray.origin
  const d = ray.dir
  let tEnter = -Infinity
  let tExit = Infinity
  let enterAxis = 0
  let exitAxis = 0

  {
    const inv = 1 / d.x
    const t1 = (prim.min.x - o.x) * inv
    const t2 = (prim.max.x - o.x) * inv
    const tN = minSafe(t1, t2)
    const tF = maxSafe(t1, t2)
    if (tN > tEnter) {
      tEnter = tN
      enterAxis = 0
    }
    if (tF < tExit) {
      tExit = tF
      exitAxis = 0
    }
  }
  {
    const inv = 1 / d.y
    const t1 = (prim.min.y - o.y) * inv
    const t2 = (prim.max.y - o.y) * inv
    const tN = minSafe(t1, t2)
    const tF = maxSafe(t1, t2)
    if (tN > tEnter) {
      tEnter = tN
      enterAxis = 1
    }
    if (tF < tExit) {
      tExit = tF
      exitAxis = 1
    }
  }
  {
    const inv = 1 / d.z
    const t1 = (prim.min.z - o.z) * inv
    const t2 = (prim.max.z - o.z) * inv
    const tN = minSafe(t1, t2)
    const tF = maxSafe(t1, t2)
    if (tN > tEnter) {
      tEnter = tN
      enterAxis = 2
    }
    if (tF < tExit) {
      tExit = tF
      exitAxis = 2
    }
  }

  if (tEnter > tExit) return null

  let t: number
  let axis: number
  let entering: boolean
  if (tEnter > tMin && tEnter <= tMax) {
    t = tEnter
    axis = enterAxis
    entering = true
  } else if (tExit > tMin && tExit <= tMax) {
    t = tExit
    axis = exitAxis
    entering = false
  } else {
    return null
  }

  // The chosen axis always has d[axis] != 0 (a zero-direction axis only
  // produces ±Infinity slab times, which never win the enter/exit race for
  // a hit inside the slab).
  const dAxis = axis === 0 ? d.x : axis === 1 ? d.y : d.z
  const sign = (entering ? -1 : 1) * Math.sign(dAxis)
  const outward: Vec3 = {
    x: axis === 0 ? sign : 0,
    y: axis === 1 ? sign : 0,
    z: axis === 2 ? sign : 0,
  }
  return finalizeHit(ray, t, outward)
}

export function intersectQuad(ray: Ray, prim: QuadPrim, tMin: number, tMax: number): Hit | null {
  // Transform the ray into object-local space (inverse quaternion).
  const ol = quatRotateInv(prim.rotation, sub(ray.origin, prim.center))
  const dl = quatRotateInv(prim.rotation, ray.dir)
  if (dl.z === 0) return null
  const t = -ol.z / dl.z
  if (t <= tMin || t > tMax) return null
  const px = ol.x + t * dl.x
  const py = ol.y + t * dl.y
  if (Math.abs(px) > prim.halfX || Math.abs(py) > prim.halfY) return null
  const outward = quatRotate(prim.rotation, { x: 0, y: 0, z: 1 })
  return finalizeHit(ray, t, outward)
}

export function intersectDisc(ray: Ray, prim: DiscPrim, tMin: number, tMax: number): Hit | null {
  const ol = quatRotateInv(prim.rotation, sub(ray.origin, prim.center))
  const dl = quatRotateInv(prim.rotation, ray.dir)
  if (dl.z === 0) return null
  const t = -ol.z / dl.z
  if (t <= tMin || t > tMax) return null
  const px = ol.x + t * dl.x
  const py = ol.y + t * dl.y
  if (px * px + py * py > prim.radius * prim.radius) return null
  const outward = quatRotate(prim.rotation, { x: 0, y: 0, z: 1 })
  return finalizeHit(ray, t, outward)
}

/**
 * Capsule = infinite-cylinder quadratic with axis clamp + two cap spheres.
 * Handles axis-parallel rays (A ≈ 0 → caps only), cap-only hits, and rays
 * starting inside (exit hit, normal flipped inward by finalizeHit).
 */
export function intersectCapsule(
  ray: Ray,
  prim: CapsulePrim,
  tMin: number,
  tMax: number,
): Hit | null {
  const ba = sub(prim.b, prim.a)
  const oa = sub(ray.origin, prim.a)
  const baba = dot(ba, ba)
  const bard = dot(ba, ray.dir)
  const baoa = dot(ba, oa)
  const rdoa = dot(ray.dir, oa)
  const oaoa = dot(oa, oa)
  const r = prim.radius

  let bestT = Infinity
  let bestOutward: Vec3 | null = null

  // Cylinder body (skip when the ray is parallel to the axis: A ≈ 0).
  const A = baba - bard * bard
  if (A > 1e-12 * baba) {
    const B = baba * rdoa - baoa * bard
    const C = baba * oaoa - baoa * baoa - r * r * baba
    const H = B * B - A * C
    if (H >= 0) {
      const sq = Math.sqrt(H)
      const tBody0 = (-B - sq) / A
      const tBody1 = (-B + sq) / A
      for (const t of [tBody0, tBody1]) {
        if (t > tMin && t <= tMax && t < bestT) {
          const y = baoa + t * bard
          if (y >= 0 && y <= baba) {
            const p = rayAt(ray, t)
            const axisPoint = add(prim.a, scale(ba, y / baba))
            bestT = t
            bestOutward = scale(sub(p, axisPoint), 1 / r)
          }
        }
      }
    }
  }

  // Cap spheres at a and b — accept only hits beyond the segment ends.
  const capA = sphereRoots(ray, prim.a, r)
  if (capA) {
    for (const t of capA) {
      if (t > tMin && t <= tMax && t < bestT) {
        const p = rayAt(ray, t)
        if (dot(sub(p, prim.a), ba) <= 0) {
          bestT = t
          bestOutward = scale(sub(p, prim.a), 1 / r)
        }
      }
    }
  }
  const capB = sphereRoots(ray, prim.b, r)
  if (capB) {
    for (const t of capB) {
      if (t > tMin && t <= tMax && t < bestT) {
        const p = rayAt(ray, t)
        if (dot(sub(p, prim.b), ba) >= 0) {
          bestT = t
          bestOutward = scale(sub(p, prim.b), 1 / r)
        }
      }
    }
  }

  if (!bestOutward) return null
  return finalizeHit(ray, bestT, bestOutward)
}

// --- Dispatch & nearest-hit ---------------------------------------------------

export function intersectPrimitive(
  ray: Ray,
  prim: Primitive,
  tMin: number,
  tMax: number,
): Hit | null {
  switch (prim.kind) {
    case 'plane':
      return intersectPlane(ray, prim, tMin, tMax)
    case 'sphere':
      return intersectSphere(ray, prim, tMin, tMax)
    case 'box':
      return intersectBox(ray, prim, tMin, tMax)
    case 'quad':
      return intersectQuad(ray, prim, tMin, tMax)
    case 'disc':
      return intersectDisc(ray, prim, tMin, tMax)
    case 'capsule':
      return intersectCapsule(ray, prim, tMin, tMax)
  }
}

/**
 * Nearest hit over all primitives. EPS_T filtering and max-ray-distance live
 * here (and only here) as defaults — the single place the t-acceptance
 * convention is set for callers.
 */
export function nearestHit(
  ray: Ray,
  prims: readonly Primitive[],
  tMin: number = EPS_T,
  tMax: number = MAX_RAY_DIST,
): Hit | null {
  let best: Hit | null = null
  for (let i = 0; i < prims.length; i++) {
    const prim = prims[i]
    if (!prim) continue
    const hit = intersectPrimitive(ray, prim, tMin, best ? best.t : tMax)
    if (hit) {
      hit.primIndex = i
      best = hit
    }
  }
  return best
}

/**
 * Typed entities for the Scene registry — id + Transform + shape descriptor
 * + material index + flags bitfield (REQUIREMENTS §4, §5.2).
 */
import type { Primitive } from '../core/intersect'
import { quatRotate } from '../math/quat'
import { add, scale as scaleVec, sub, vec3, type Vec3 } from '../math/vec3'
import type { Transform } from './Transform'

// Entity flags bitfield (REQUIREMENTS §5.2) — all reserved now.
export const FLAG_MIRROR = 1
export const FLAG_EMITTER = 2
export const FLAG_RECEIVER = 4
export const FLAG_PICKABLE = 8
export const FLAG_BEAM_SEGMENT = 16
export const FLAG_SELECTED = 32

/**
 * Local-space shape descriptors. The entity Transform places them in the
 * world; toPrimitive() resolves the world-space primitive consumed by both
 * the CPU kernel and the GPU serializer.
 */
export type ShapeDescriptor =
  /** Planes are world-space by nature (infinite). */
  | { kind: 'plane'; normal: Vec3; d: number }
  | { kind: 'sphere'; radius: number }
  /** Axis-aligned box: world AABB = position ± halfExtents·scale. */
  | { kind: 'box'; halfExtents: Vec3 }
  /** Rectangle in local XY plane, normal +Z, rotated by transform.rotation. */
  | { kind: 'quad'; halfX: number; halfY: number }
  /** Disc in local XY plane, normal +Z. */
  | { kind: 'disc'; radius: number }
  /** Capsule along local Y: segment position ± up·halfHeight. */
  | { kind: 'capsule'; halfHeight: number; radius: number }

export interface Entity {
  id: number
  transform: Transform
  shape: ShapeDescriptor
  materialIdx: number
  flags: number
}

/** Resolve the world-space primitive for an entity. */
export function toPrimitive(e: Entity): Primitive {
  const t = e.transform
  switch (e.shape.kind) {
    case 'plane':
      return { kind: 'plane', normal: e.shape.normal, d: e.shape.d }
    case 'sphere':
      return { kind: 'sphere', center: t.position, radius: e.shape.radius }
    case 'box': {
      const h = vec3(
        e.shape.halfExtents.x * t.scale.x,
        e.shape.halfExtents.y * t.scale.y,
        e.shape.halfExtents.z * t.scale.z,
      )
      return { kind: 'box', min: sub(t.position, h), max: add(t.position, h) }
    }
    case 'quad':
      return {
        kind: 'quad',
        center: t.position,
        rotation: t.rotation,
        halfX: e.shape.halfX,
        halfY: e.shape.halfY,
      }
    case 'disc':
      return { kind: 'disc', center: t.position, rotation: t.rotation, radius: e.shape.radius }
    case 'capsule': {
      const axis = quatRotate(t.rotation, vec3(0, 1, 0))
      const offset = scaleVec(axis, e.shape.halfHeight)
      return {
        kind: 'capsule',
        a: sub(t.position, offset),
        b: add(t.position, offset),
        radius: e.shape.radius,
      }
    }
  }
}

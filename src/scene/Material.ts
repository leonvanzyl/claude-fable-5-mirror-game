/**
 * Material definition (Feature 06). Serialized into the material storage
 * buffer by src/gpu/layout.ts writeMaterialRecord — vec4-packed only.
 */
import type { Vec3 } from '../math/vec3'
import { vec3 } from '../math/vec3'

export interface Material {
  albedo: Vec3
  /** 0 = perfect mirror, 1 = fully diffuse (used from Feature 07). */
  roughness: number
  emissive: Vec3
  /** Radiance multiplier; > 0 marks this material as a light source. */
  emissiveStrength: number
  /** 0 = dielectric, 1 = metal (Fresnel F0 = albedo when metallic). */
  metallic: number
}

/**
 * Visual-mirror threshold — ⚠ mirrored as MIRROR_ROUGHNESS_MAX in
 * trace.wgsl. Surfaces below this roughness continue the reflection chain.
 * Level validation uses it to keep the gameplay FLAG_MIRROR and the visual
 * mirror definition in agreement (final-review debt item #2).
 */
export const MIRROR_ROUGHNESS_MAX = 0.2

export function isVisuallyMirror(material: Material): boolean {
  return material.roughness < MIRROR_ROUGHNESS_MAX
}

export function makeMaterial(partial: Partial<Material> = {}): Material {
  return {
    albedo: partial.albedo ?? vec3(0.5, 0.5, 0.5),
    roughness: partial.roughness ?? 1,
    emissive: partial.emissive ?? vec3(0, 0, 0),
    emissiveStrength: partial.emissiveStrength ?? 0,
    metallic: partial.metallic ?? 0,
  }
}

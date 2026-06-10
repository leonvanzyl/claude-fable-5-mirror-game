/**
 * Scene registry of typed entities. No components framework, no event bus —
 * systems are plain modules making direct calls (REQUIREMENTS §4).
 */
import type { Primitive } from '../core/intersect'
import { toPrimitive, type Entity, type ShapeDescriptor } from './Entity'
import type { Material } from './Material'
import type { Transform } from './Transform'

export class Scene {
  private entities_: Entity[] = []
  private materials_: Material[] = []
  private nextId = 1
  /** Bumped on any change that affects GPU scene data (REQUIREMENTS §5.1). */
  version = 1

  addMaterial(material: Material): number {
    this.materials_.push(material)
    this.bumpVersion()
    return this.materials_.length - 1
  }

  get materials(): readonly Material[] {
    return this.materials_
  }

  add(spec: {
    transform: Transform
    shape: ShapeDescriptor
    materialIdx?: number
    flags?: number
  }): Entity {
    const entity: Entity = {
      id: this.nextId++,
      transform: spec.transform,
      shape: spec.shape,
      materialIdx: spec.materialIdx ?? 0,
      flags: spec.flags ?? 0,
    }
    this.entities_.push(entity)
    this.bumpVersion()
    return entity
  }

  get(id: number): Entity | undefined {
    return this.entities_.find((e) => e.id === id)
  }

  get entities(): readonly Entity[] {
    return this.entities_
  }

  get primCount(): number {
    return this.entities_.length
  }

  /** Call after mutating any entity transform/shape/flags. */
  bumpVersion(): void {
    this.version++
  }

  /** World-space primitives, index-aligned with the entity list. */
  primitives(): Primitive[] {
    return this.entities_.map(toPrimitive)
  }
}

# Feature 04 — Scene Storage Buffer & GPU/CPU Parity

**Milestone:** M3 · **Depends on:** 03 · **Gate:** `npm run verify` green + parity ≥99% + artifact review
**Why parity lands here:** at the raw-intersection level, *before* lighting exists to pollute the comparison. This is the project's structural defense against WGSL struct-layout bugs (risk #2) and CPU↔GPU drift (risk #10).

## Goal

Primitives move from hardcoded WGSL into a storage buffer serialized from the TS `Scene`. All six primitive types render. The GPU↔CPU parity harness proves the WGSL port and the byte layout simultaneously — and stays in the suite forever.

## Requirements

- [ ] R1. `Scene` / `Entity` / `Transform`: entities = `id` + transform (position, quaternion, scale-where-meaningful) + shape descriptor + materialIdx + flags bitfield (REQUIREMENTS §5.2 — all flags reserved now, even unused ones).
- [ ] R2. `src/gpu/layout.ts`: every byte offset/stride constant for the primitive record — `1 × vec4<u32>` meta (kind, materialIdx, flags, pad) + `4 × vec4<f32>` data = **80-byte stride**. **No `vec3`, no bare scalars** in the WGSL struct (REQUIREMENTS §5.1). Constants mirrored as comments in `common.wgsl`.
- [ ] R3. `SceneBuffer`: serializes the Scene into a storage buffer using *only* `layout.ts` constants; full rewrite only when `sceneVersion` changes; `primCount` uniform kept exact (robust-buffer-access clamps OOB silently — an inflated count hides bugs).
- [ ] R4. `trace.wgsl` loops over the buffer for all six primitive kinds (port each from `core/intersect.ts` function-for-function); orientation as quaternion, ray transformed to object-local space for box/quad/disc.
- [ ] R5. Debug render-mode uniform (REQUIREMENTS §5.6): modes 1 (normals), 2 (primId-as-color), 3 (hit-t grayscale) implemented; `__mirrorforge.setRenderMode(n)` wired.
- [ ] R6. Parity harness (`src/debug/parity.ts` + `__mirrorforge.runParityCheck()`): a debug dispatch renders `(primId, t)` per pixel at 64×64 into a **storage buffer** (buffers dodge the 256-byte `bytesPerRow` texture-readback alignment rules) → copy to a `MAP_READ` staging buffer → `mapAsync` → compare against the CPU tracer over identical camera rays on a `fixtures.ts` scene. Dev-mode only; production frames never stall.

## Technical implementation

**Files:** `src/scene/{Scene,Entity,Transform}.ts`, `src/gpu/{layout,SceneBuffer}.ts`, `src/shaders/{common,trace}.wgsl` (buffer loop + render modes), `src/debug/parity.ts`, `tests/unit/layout.test.ts`, `tests/unit/scene.test.ts`, `tests/e2e/parity.spec.ts`, `tests/e2e/all-primitives.spec.ts`.

**Steps:** layout.ts + byte-golden unit test (serialize one known primitive → assert exact `Float32Array`/`Uint32Array` contents) → Scene/Entity/SceneBuffer → WGSL buffer loop, one primitive kind at a time, eyeballing the normals view after each → render modes → parity harness last.

**Key decisions / gotchas:**
- **Quaternion convention must match TS↔WGSL** (component order, rotation direction). The parity test is what catches a mismatch — don't skip the quad/disc/box fixtures that exercise rotation.
- Parity tolerances: `t` within **1e-3 relative** (CPU f64 vs GPU f32 — never exact), primId exact on **≥99%** of pixels (silhouette-edge ties excused).
- Mock-chamber test scene must include *every* primitive kind at once (floor plane, wall quads, spheres, a box pedestal, a disc, a capsule).

## Expected visible result

A mock chamber in normals view: floor + two walls, a box pedestal, two spheres, one disc, one capsule — every primitive type identifiable, correctly oriented, correctly occluding each other.

## Acceptance criteria

- [ ] Layout byte-golden unit test passes (hand-written expected bytes).
- [ ] `runParityCheck()` ⇒ `agreeRatio ≥ 0.99`, `maxTErr ≤ 1e-3` relative, asserted in `parity.spec.ts` — **this spec remains in the suite permanently** (pairing rule, REQUIREMENTS §5.4).
- [ ] All six primitive kinds visible and identifiable in `artifacts/f04-all-primitives.png`; render modes 1/2/3 switchable via hook (probe: primId mode yields flat per-object colors).
- [ ] `__mirrorforge.dump()` reports correct `primCount`.
- [ ] `npm run verify` green.

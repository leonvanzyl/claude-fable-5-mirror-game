# Feature 02 — Math Library & CPU Ray-Intersection Kernel

**Milestone:** M1 · **Depends on:** 01 · **Gate:** `npm run verify` green (no visual change this feature)
**Why now:** the design mirrors intersection math CPU↔GPU. Writing the TypeScript kernel first — exhaustively unit-tested — means the WGSL in Features 03–04 is a *port of proven code*, and the parity test validates the port rather than two unproven implementations validating each other.

## Goal

A dependency-free math library (`vec3`, `mat4`, `quat`, scalar helpers) and the CPU ray kernel: ray type, `reflect()`, analytic intersections for **all six primitives** (plane, sphere, box, quad, disc, capsule) with nearest-hit selection — the single source of truth later consumed by the WGSL port (F03/F04), the beam simulator (F08), and picking (F09).

## Requirements

- [x] R1. `src/math/`: `vec3.ts` (add/sub/scale/dot/cross/normalize/length/lerp), `mat4.ts` (multiply, inverse, transpose, perspective, lookAt/view-from-basis, transform point/dir), `quat.ts` (from-axis-angle, multiply, rotate-vector, to-mat4), `scalar.ts` (clamp, lerp, approxEq). Plain functions over `{x,y,z}` objects — readability and WGSL-portability over micro-optimization.
- [x] R2. `src/core/constants.ts`: `EPS_T`, `EPS_OFFSET = 1e-3`, max ray distance — **the shared contract with WGSL** (REQUIREMENTS §5.3); header comment states it is mirrored in `common.wgsl`.
- [x] R3. `src/core/ray.ts` + `src/core/intersect.ts`: per-primitive intersection functions + `nearestHit(ray, prims)` returning `{ t, point, normal, primIndex } | null`. Conventions enforced *here, once*: `t > EPS_T` filtering in one place; normals flipped so `dot(N, rayDir) < 0`.
- [x] R4. Box uses the **robust slab method** (inf-safe per-axis min/max form; correct for exactly axis-aligned rays). Quad/disc test in object-local space (ray transformed by inverse quaternion). Capsule = infinite-cylinder quadratic with axis clamping + cap spheres.
- [x] R5. `src/core/reflect.ts`: `R = D − 2·dot(D,N)·N`.
- [x] R6. `src/levels/fixtures.ts`: small hand-built scenes (e.g. unit sphere at origin; two-mirror periscope; mixed-primitive mini-chamber) reused by vitest now and the F04 parity harness later.
- [x] R7. Import purity: nothing in `src/math`/`src/core` imports DOM/GPU/WGSL (REQUIREMENTS §4).

## Technical implementation

**Files:** `src/math/{vec3,mat4,quat,scalar}.ts`, `src/core/{ray,intersect,reflect,constants}.ts`, `src/levels/fixtures.ts`, `tests/unit/{vec3,mat4,quat,intersect-plane,intersect-sphere,intersect-box,intersect-quad,intersect-disc,intersect-capsule,nearest-hit,reflect}.test.ts`.

**Steps:** math lib → constants → per-primitive intersections (test each as it lands) → nearestHit → reflect → fixtures.

**Key decisions / gotchas:**
- Write WGSL-portable code: no clever closures/classes in the kernel — straight-line arithmetic that can be transliterated to WGSL function-for-function.
- Capsule is the hardest primitive (axis-parallel rays, cap-only hits, ray starting inside). It only ever carries beams, so edge-case failures are cosmetic — but test it heavily *now* while it's cheap.
- Sphere quadratic: use the numerically stable form (avoid catastrophic cancellation when `b ≈ √disc`).

## Expected visible result

Unchanged screen (still Feature 01's hue cycle). The proof is the test suite — the one acceptable non-visual feature.

## Acceptance criteria

- [x] ~40+ unit tests pass, covering per-primitive **hit / miss / grazing / inside / behind-origin** cases with hand-derivable answers.
- [x] `reflect` invariants tested: `|R| = 1`, angle-of-incidence symmetry, `dot(R,N) = −dot(D,N)`.
- [x] Property check: for a set of seeded-random rays, every reported hit point satisfies the primitive's surface equation within tolerance.
- [x] `nearestHit` picks the correct primitive with overlapping candidates; respects `EPS_T` and max distance.
- [x] `npm run verify` green; fixtures exported and consumed by at least one test.

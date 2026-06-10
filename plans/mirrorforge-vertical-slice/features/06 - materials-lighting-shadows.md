# Feature 06 — Materials, Direct Lighting & Shadows

**Milestone:** M5 · **Depends on:** 05 · **Gate:** `npm run verify` green + artifact review
**Debugging stance:** lighting bugs are visual. The two new debug render modes (albedo, direct-light-only) exist so "the image is too dark" is diagnosed by switching modes, not by guessing at math.

## Goal

The scene looks *lit*: material system (storage buffer), Lambert diffuse with shadow rays toward emissive lights, emissive primitives, a small ambient floor, and tonemapping + gamma in the blit pass.

## Requirements

- [x] R1. `Material` + material storage buffer: `albedo (rgb) + roughness`, `emissive (rgb) + emissiveStrength`, `metallic + 3 reserved` — **vec4-packed only**, offsets in `layout.ts`, byte-golden test extended.
- [x] R2. Light list: a uniform holding indices of emissive primitives (lights *are* emissive prims — no separate light entity type). Deterministic center-point sampling this feature; jittered area sampling arrives with accumulation in Feature 07 (→ soft shadows when idle).
- [x] R3. `trace.wgsl` direct lighting: for the primary hit — `ambient + Σ lights [ albedo/π · max(0, N·L) · lightEmissive · falloff(1/d²) · visibility ]`; visibility via a shadow ray from `hit + N·EPS_OFFSET` toward the light, occluded = 0. Emissive materials add their own emission. One shadow ray per light this feature (light count ≤ 2 in test scenes).
- [x] R4. Tonemap in `blit.wgsl`: ACES-approx (or Reinhard) + gamma 2.2; HDR values stay linear in the rgba16float texture.
- [x] R5. Debug modes 4 (albedo) and 5 (direct light only, untonemapped scale) implemented; mode 0 (beauty) becomes the default.
- [x] R6. Mock chamber upgraded with distinct materials: matte floor, colored walls, one strongly emissive panel (the room's key light), grey box, colored spheres.

## Technical implementation

**Files:** `src/scene/Material.ts`, `src/gpu/{layout,SceneBuffer}.ts` (material buffer), `src/shaders/{common,trace,blit}.wgsl`, `tests/unit/material-layout.test.ts`, `tests/e2e/lighting.spec.ts`.

**Key decisions / gotchas:**
- **Shadow acne** is the expected first bug — the `EPS_OFFSET` origin shift must come from the shared constants, and the shadow ray must exclude `t > distance-to-light` hits (don't let geometry *behind* the light occlude).
- **Tonemapping hides energy bugs** (everything "kind of works" at 2× brightness). The direct-light-only debug mode is the honest view — use it to validate falloff before trusting beauty.
- Keep light count explicit and tiny; no light arrays in material records.

## Expected visible result

A recognizably *lit* chamber: directional shading on the spheres, hard shadows cast away from the emissive panel in geometrically correct directions, visibly distinct materials, the emissive panel glowing near-white.

## Acceptance criteria

- [x] e2e probes: a known shadowed-region pixel has luminance < **0.6 ×** a known lit-region pixel; emissive-panel pixel near-saturated; albedo mode shows flat unshaded colors.
- [x] Shadow direction in the artifact is geometrically consistent with the emissive panel's position (agent visual check — primary gate for this feature).
- [x] Debug modes 0/4/5 switchable via hook and visibly different.
- [x] `artifacts/f06-lit-chamber.png` reviewed; `npm run verify` green.

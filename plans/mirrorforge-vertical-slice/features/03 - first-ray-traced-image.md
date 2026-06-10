# Feature 03 — First Ray-Traced Image (Compute → Blit)

**Milestone:** M2 · **Depends on:** 02 · **Gate:** `npm run verify` green + artifact review
**Scope discipline:** the scene is **hardcoded in WGSL** this feature. That makes this feature validate *pipeline plumbing only* — the scene storage buffer (Feature 04) is a separate failure domain, and the two must never overlap during debugging.

## Goal

The canonical ray-tracer hello-world through the full pipeline: WGSL compute pass traces hardcoded primitives → writes an `rgba16float` storage texture → fullscreen-triangle blit to canvas. Normals visualized as RGB; sky gradient on miss. The Y-flip convention is decided here, once, forever.

## Requirements

- [ ] R1. `src/shaders/common.wgsl` (shared structs, constants mirrored from `core/constants.ts`, ray-gen helper) + `trace.wgsl` (compute entry) + `blit.wgsl` (vertex+fragment).
- [ ] R2. `ShaderComposer`: WGSL has no `#include` — concatenate `common + trace` at module creation and **record per-file line offsets** so `getCompilationInfo()` diagnostics map back to real file/line.
- [ ] R3. `createShaderModuleChecked()` helper (REQUIREMENTS §5.8): awaits `getCompilationInfo()`, throws formatted errors (translated line numbers), feeds `__mirrorforge.errors`. `pushErrorScope('validation')`/`popErrorScope` around pipeline + bind-group creation. **Mandatory for every shader module from now on.**
- [ ] R4. TracePipeline: compute, workgroup **8×8** with `if (any(gid.xy >= dims)) { return; }` guard, ceil-div dispatch. Output: `rgba16float` **write-only** storage texture (HDR-ready for F06; never read_write — core WebGPU forbids it for this format).
- [ ] R5. BlitPipeline: fullscreen triangle (3 vertices, no vertex buffer), samples the storage texture, writes the canvas (preferred format — which is why this pass must exist: `bgra8unorm` is not storage-bindable).
- [ ] R6. Hardcoded WGSL scene: ground plane + **three spheres at asymmetric positions** (different heights/offsets), fixed camera. Hit → `color = N * 0.5 + 0.5` (normals as RGB). Miss → vertical sky gradient.
- [ ] R7. Ray generation per REQUIREMENTS §6 with the fixed convention `ndcY = 1 − 2(py + 0.5)/h`. Camera uniform (mat4/vec4-only struct) serialized from TS even though the camera is static — the serializer is reused forever.
- [ ] R8. Bind group plan locked: g0 = frame/camera uniforms, g1 = scene (unused this feature), g2 = outputs (REQUIREMENTS §5.5).

## Technical implementation

**Files:** `src/shaders/{common,trace,blit}.wgsl`, `src/gpu/ShaderComposer.ts`, `src/gpu/pipelines/{TracePipeline,BlitPipeline}.ts`, `src/render/Renderer.ts` (owns pass encoding: compute → blit per frame), camera-uniform serializer (seed of `src/gpu/layout.ts`), `tests/e2e/first-image.spec.ts`.

**Steps:**
1. ShaderComposer + checked module creation (do this *first* — every shader bug after this point becomes a readable error instead of a black screen).
2. Blit pipeline alone, sampling a tiny test pattern written via `queue.writeTexture` → proves blit + canvas config independently.
3. Trace pipeline with the hardcoded scene (port `intersect.ts` sphere/plane functions line-by-line into WGSL).
4. Wire Renderer: trace pass → blit pass per frame, replacing the F01 clear loop.

**Why these scene/visual choices (preserve them in the test):**
- **Normals-as-RGB** validates intersection + normal math at a glance — flat albedo can't reveal wrong normals — and gives strong stable colors for pixel probes.
- **Asymmetric sphere layout** makes a Y-flip (the most common first bug in WebGPU: NDC is y-up, storage-texture coords are y-down) instantly visible and testable.
- **Sky gradient** proves the miss path executes.

## Expected visible result

Three RGB-gradient-shaded spheres of different apparent sizes/heights resting above a normals-colored ground plane, under a smooth vertical sky gradient. Crisp silhouettes, no banding, no upside-down layout.

## Acceptance criteria

- [ ] e2e pixel probes (screenshot decode): sphere-center pixel ≈ expected normal color ± tolerance; sky pixel matches gradient hue; **an up/down probe pair that hard-fails if the image is Y-flipped**.
- [ ] `getCompilationInfo` clean for all modules; `__mirrorforge.errors` empty.
- [ ] `artifacts/f03-first-image.png` saved; agent visually confirmed it matches "Expected visible result".
- [ ] `npm run verify` green.

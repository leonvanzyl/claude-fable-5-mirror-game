# MirrorForge — Vertical Slice: Requirements & Feature Index

> Initiative folder: `plans/mirrorforge-vertical-slice/`
> Source brief: [`PROMPT.md`](../../PROMPT.md) (repo root)
> Features: [`features/`](./features/) — one file per milestone, implemented strictly in order.

---

## 1. Overview

**MirrorForge** is a browser-based mini game engine plus a playable reflection-puzzle demo. The player views a reflective chamber from an orbiting camera. A light emitter fires a beam; the player clicks and rotates mirrors so the beam reaches a receiver. When it does, the puzzle is won.

This is a **vertical slice**: a small custom engine (renderer, scene, input, game loop, level format, debug tooling) proving it can render a visually impressive ray-traced scene and support a real game on top — not a Unity competitor.

The build is executed by an agentic coding workflow, **one feature file at a time, in numeric order**. Each feature has its own verification gate; a feature is not done until its gate passes.

## 2. Confirmed decisions (locked — do not relitigate)

| Decision | Choice | Why |
|---|---|---|
| Rendering | **Full-scene compute-shader ray tracing in WGSL** over analytic primitives | Exact recursive mirror reflections; same math reusable CPU-side for gameplay; genuinely impressive and tractable at this scene size. Honest framing: this is *compute-shader ray tracing*, not hardware RTX. |
| Camera / interaction | **Orbit "diorama"** (drag rotate, wheel zoom) + click-select mirrors | Understandable in 10 seconds; no walk physics/collision; scope goes into rendering polish |
| Browser support | **WebGPU-only**, polished unsupported-browser screen with failure reason | One excellent renderer instead of two mediocre ones |
| Proof | **Vitest unit tests + Playwright e2e with per-feature screenshots** | Agent can self-verify visuals; screenshot trail doubles as demo footage |
| Architecture | **No heavyweight ECS** — typed entities in a Scene registry + plain system modules | ~20 gameplay entities; registries keep the code legible for an agent across sessions |
| Dependencies | **Zero runtime dependencies** (own vec3/mat4/quat lib) | The engineering is the point. Dev deps are whitelisted: `typescript`, `vite`, `vitest`, `@playwright/test`, `@webgpu/types` — these do **not** violate the rule. |

Rejected rendering alternatives (one line each, for the record): hybrid raster + RT reflections (≈2× pipeline surface to debug), ray-marched SDFs (weaker CPU/GPU math parity for exact mirrors), raster + planar render-to-texture (visually conventional, recursion gets ugly), full progressive path tracing (noise during interaction — the game is *always* interacting), WebGL2 fallback (a second renderer for reach we don't need).

## 3. Rendering pipeline (final)

```
[Compute pass: trace.wgsl]                  per pixel:
  camera basis → primary ray                  nearest-hit over ≤80 analytic prims
  iterative bounce loop                       (plane, sphere, box, quad, disc, capsule)
  3 bounces moving / 6 while idle             direct light + shadow ray per bounce
  Schlick Fresnel, metals, emissives          analytic beam glow k/(1+d²)
        ↓ writes
  rgba16float WRITE-ONLY storage texture
        ↓
[Accumulate: array<vec4f> STORAGE BUFFER]   running mean while idle; reset on dirty
        ↓
[Blit: fullscreen triangle]                 tonemap (ACES or Reinhard) + gamma → canvas
```

Non-negotiable constraints baked into this shape:
- **Accumulation lives in a storage buffer, not a texture.** Core WebGPU restricts `read_write` storage textures to `r32float/r32uint/r32sint` — the naive "accumulate into rgba16float texture" fails validation.
- **The blit pass is mandatory.** The preferred canvas format (`bgra8unorm` on Windows) is not storage-bindable; compute can never write the canvas directly.
- **Beam glow is analytic inside the trace loop** (distance-to-segment falloff, ≤16 segments) — no post-process bloom pipelines, and the glow appears *in reflections*. Post bloom is an explicit stretch goal only (Feature 10).
- WGSL has no recursion → bounce loop is iterative with a throughput accumulator.
- Progressive accumulation runs **only when idle** (camera + scene version counters); RNG seed is **frozen while moving** so the 1-spp image is stably aliased, not crawling.

## 4. Engine architecture & folder structure

Systems are plain modules operating on a `Scene` registry of typed entities (`id`, `Transform`, shape descriptor, material index, flags bitfield). No components framework, no events bus — direct calls from the game loop.

```
mirror-forge/
  index.html  package.json  tsconfig.json  vite.config.ts  vitest.config.ts  playwright.config.ts
  src/
    main.ts                  # boot, wiring, RAF loop ownership
    math/                    # vec3.ts mat4.ts quat.ts scalar.ts   (pure, zero imports)
    core/                    # ray.ts intersect.ts reflect.ts constants.ts  (CPU kernel = source of truth)
    gpu/                     # GpuContext.ts ShaderComposer.ts SceneBuffer.ts layout.ts
      pipelines/             # TracePipeline.ts AccumPipeline.ts BlitPipeline.ts
    render/                  # Renderer.ts Accumulator.ts
    scene/                   # Scene.ts Entity.ts Transform.ts Material.ts OrbitCamera.ts
    input/                   # InputManager.ts
    game/                    # GameLoop.ts BeamSimulator.ts PickingSystem.ts MirrorController.ts PuzzleSystem.ts
    levels/                  # level1.ts fixtures.ts   (typed TS data modules)
    ui/                      # Hud.ts DebugOverlay.ts UnsupportedScreen.ts   (DOM, not GPU-rendered)
    debug/                   # hook.ts parity.ts
    shaders/                 # common.wgsl trace.wgsl blit.wgsl  (Vite ?raw imports)
    types/                   # wgsl.d.ts
  tests/unit/  tests/e2e/
  artifacts/                 # per-feature screenshots + state dumps (gitignored ok, but kept locally)
  plans/mirrorforge-vertical-slice/   # this folder
```

**Import purity rule:** `src/math` and `src/core` import nothing outside themselves and never touch WGSL/DOM/GPU — vitest must run them with zero browser machinery.

## 5. Global contracts (binding on every feature)

### 5.1 GPU data layout
- **`vec3` and bare scalars are BANNED in all GPU-visible structs** (WGSL 16-byte alignment of `vec3<f32>` is the project's #1 silent-garbage bug class).
- Primitive record = `1 × vec4<u32>` meta (kind, materialIdx, flags, pad) + `4 × vec4<f32>` data = **80-byte stride**. Camera/frame uniforms use `mat4x4<f32>` and `vec4` only.
- Every byte offset lives in **`src/gpu/layout.ts`** — the single TS↔WGSL contract — unit-tested against hand-written expected `Float32Array` bytes, and mirrored as comments in `common.wgsl`.
- Buffer writes: camera/frame uniforms via `queue.writeBuffer` every frame (<300 B); scene buffer full rewrite only when `sceneVersion` changes; beam segments are partial writes into a reserved 16-slot tail region. **No staging-ring machinery** — explicitly out of scope.

### 5.2 Entity flags bitfield
`MIRROR=1, EMITTER=2, RECEIVER=4, PICKABLE=8, BEAM_SEGMENT=16, SELECTED=32`

### 5.3 Epsilon & precision policy
- `src/core/constants.ts` mirrored verbatim in `common.wgsl`: `EPS_T` (minimum accepted hit t), `EPS_OFFSET = 1e-3` (secondary-ray origin = `hit + N * EPS_OFFSET`).
- Box intersection uses the robust slab method (inf-safe min/max form); never normalize near-zero vectors.
- CPU runs f64, GPU runs f32 → all parity comparisons use **relative tolerance ~1e-3, never equality**.
- Hit normals are always flipped so `dot(N, rayDir) < 0`.

### 5.4 The pairing rule (non-negotiable)
`src/core/intersect.ts` and the WGSL intersection block are a **pair**. Any edit to one requires editing the other in the same change and re-running the parity spec (`tests/e2e/parity.spec.ts`). No "quick shader fixes" that touch intersection math alone.

### 5.5 Bind group plan (fixed)
group 0 = frame/camera uniforms · group 1 = scene + materials + lights · group 2 = output targets (storage texture, accumulation buffer).

### 5.6 Debug render modes (uniform `renderMode`)
`0 = beauty (default once lighting exists) · 1 = normals as RGB · 2 = primitive-ID as color · 3 = hit-t grayscale · 4 = albedo · 5 = direct light only`. Features state which modes they introduce. These are how an agent debugs "image looks wrong" without guessing.

### 5.7 `window.__mirrorforge` hook (the verification spine)
```ts
{ ready: boolean, frameCount: number, fps: number, frameMs: number, accumFrames: number,
  errors: string[],            // uncapturederror + device.lost + shader compile diagnostics
  dump(): { camera: {azimuth, elevation, dist}, primCount, materialCount,
            beam: {segments: [x,y,z][][], hitReceiver: boolean}, puzzleState,
            selectedEntityId, renderScale, bounces, resolution: [w, h] },
  readPixels(x, y, w, h): Promise<Float32Array>,   // dev-only pre-tonemap HDR readback
  runParityCheck(): Promise<{agreeRatio, maxTErr}>, // dev-only
  setMirrorAngle(id: number, radians: number): void,
  resetPuzzle(): void, setRenderMode(n: number): void }
```
Fields appear progressively (each feature lists its additions), but names/shapes are fixed here. **Every e2e test asserts `errors` is empty.**

### 5.8 GPU error funnel
All GPU failure paths feed `__mirrorforge.errors`: `device.addEventListener('uncapturederror', …)`, `device.lost.then(…)`, a mandatory `createShaderModuleChecked()` helper that awaits `getCompilationInfo()` and throws formatted messages (line numbers translated through ShaderComposer's per-file offsets), and `pushErrorScope('validation')`/`popErrorScope` around pipeline + bind-group creation. This turns "black screen, no exception" into a red test.

### 5.9 npm scripts & gate
`dev` (vite) · `build` · `preview` · `test` (vitest run) · `e2e` (playwright test) · **`verify` = `tsc --noEmit && vitest run && playwright test`** — the done-criteria gate for every feature.

### 5.10 Artifacts & agent self-verification
Every feature's e2e spec unconditionally saves `artifacts/fNN-<name>.png` and `artifacts/fNN-state.json` (the `dump()` output). Before declaring a feature done, the implementing agent must **open the PNG with its Read tool and compare it against the feature's "Expected visible result" section**, cross-checking numbers in the state dump. Structural pixel probes guard regressions; agent eyes + state dump sign off milestones.

## 6. Math & science reference

- **Coordinate spaces:** object/local → (model matrix, TRS from `Transform`) → world → (view matrix = inverse camera pose) → view → (perspective projection) → clip → (÷w) → NDC → (viewport) → screen. Homogeneous coordinates make translation+projection linear in mat4. The **inverse view-projection** maps screen points back to world rays (picking).
- **Ray:** `P(t) = O + t·D`, `D` normalized, accept hits with `t > EPS_T`, nearest-hit wins, max ray distance caps marching.
- **Primary ray generation** (identical formula CPU & WGSL): pixel → NDC with the **fixed y-flip convention** `ndcY = 1 − 2(py + 0.5)/h`; ray dir = `normalize(forward + ndcX·tan(fov/2)·aspect·right + ndcY·tan(fov/2)·up)` from the camera basis (position, forward/right/up derived from azimuth/elevation/distance around a target).
- **Intersections:** plane `t = (d − O·N)/(D·N)`; sphere via quadratic on `|O + tD − C|² = r²`; box via robust slab (per-axis `(min−O)/D`, `(max−O)/D` with inf handling, `tEnter = max(min pairs)`, `tExit = min(max pairs)`); quad/disc = plane hit + local-extent / radius test (ray transformed to object-local space via inverse quaternion); capsule = infinite-cylinder quadratic with axis clamp + two cap spheres. Normal derived per primitive at the hit point, then flipped toward the ray.
- **Reflection law:** angle of incidence = angle of reflection; `R = D − 2·dot(D, N)·N`. Used identically for: visual mirror bounces (WGSL), the gameplay beam (CPU), and metallic shading direction.
- **Lighting model:** Lambert diffuse `max(0, N·L)`; inverse-square falloff; one shadow ray per bounce toward a sampled emissive light; emissive materials (RGB × strength); small constant ambient floor; **Schlick Fresnel** `F = F0 + (1−F0)(1−cosθ)⁵` with `F0 = 0.04` for dielectrics and `F0 = albedo` for metals; energy conservation via a throughput vector multiplied down the bounce chain (no surface adds energy except emissives).
- **Rendering equation, simplified:** outgoing = emitted + integral of incoming over hemisphere. We approximate with: direct lighting (shadow-rayed) + perfect/glossy mirror chain (deterministic) + **idle-only Monte Carlo accumulation** (jittered AA + area-light sampling → soft shadows converge over ≤256 frames). Full path tracing is rejected: the puzzle is interactive, accumulation would reset constantly and the player would mostly see noise.
- **Gameplay beam (deterministic, CPU):** start at emitter, nearest-hit, reflect only on `MIRROR`-flagged prims, stop on anything else, ≤16 segments; receiver detection = the nearest-hit primitive *is* the receiver (single code path, no proximity heuristics).
- **Performance math (why the knobs exist):** worst case ≈ 1920×1080 × DPR 1.5 ≈ 3.1 M pixels × 6 bounces × (~80 hit tests + ~80 shadow tests) ≈ **3×10⁹ intersection tests/frame** — too much for integrated GPUs. Tamed by: internal `renderScale`, moving-vs-idle bounce split (3/6), one shadow ray per bounce, prim budget ≤80, accumulation pause at 256 frames.

## 7. Game design

**Concept (readable in 10 s):** a dim reflective chamber; a bright beam fires from an emitter and stops on a wall; obviously-rotatable mirrors sit in the room; receiver is a dark ringed disc. Rotate the mirrors → beam zigzags → receiver lights up → win.

**Controls:** drag = orbit · wheel = zoom · click mirror = select (pulsing emissive tint) · drag horizontally / Q,E = rotate selected mirror (yaw-only, continuous, no snapping) · R / HUD button = reset.
**Win:** beam's nearest-hit is the receiver → receiver emissive ramps up, beam shifts color, HUD banner "SOLVED", reset offered. Receiver disc radius gives a few degrees of angular tolerance.
**HUD (DOM, not GPU):** title/controls overlay at start, minimal in-game hints, win banner, reset button.

**Level 1:** floor + 3 walls (one wall mirror-finish), emitter on left wall, receiver disc on right wall behind a blocking pillar, 2 rotatable mirror panels on pedestals + 1 fixed decorative mirror, 2–3 decorative metallic spheres/capsules. Solution needs 2–3 bounces. Initial mirror angles make the beam miss visibly.

## 8. Level format

Typed TypeScript data module (no parser to build, comments allowed):
```ts
interface LevelDef {
  name: string
  camera: { azimuth: number; elevation: number; dist: number; target: Vec3 }
  materials: MaterialDef[]
  entities: EntityDef[]          // shape + transform + materialIdx + flags
  emitter: { entityId: ID; dir: Vec3 }
  receiver: { entityId: ID }
  mirrors: { entityId: ID; initialYaw: number; solutionYaw: number }[]  // solutionYaw for tests
  maxBounces: number
}
```
`src/levels/level1.ts` is the demo; `src/levels/fixtures.ts` holds tiny scenes shared by vitest and the parity harness.

## 9. Performance budget & quality presets

| Preset | renderScale | bounces moving | bounces idle |
|---|---|---|---|
| low | 0.5 | 2 | 4 |
| medium (default) | 0.75 | 3 | 6 |
| high | 1.0 | 4 | 6 |

Effective resolution = canvas px × `min(devicePixelRatio, 1.5)` × renderScale. Primitive budget ≤80 (incl. 16 beam slots). Accumulation caps at 256 frames then pauses dispatching entirely (idle = zero GPU work). Floors: **≥30 fps at renderScale 1.0 on the dev machine measured at Feature 07** (the perf cliff lands there, not at polish); 60 fps target at medium preset.

## 10. Testing strategy

- **L0 — vitest (pure logic, ms-fast):** math identities (`inverse(M)·M ≈ I`, cross orthogonality, quat round-trips); per-primitive hit/miss/grazing/inside/behind-origin cases with hand-derivable answers (capsule heaviest); `reflect` invariants (`|R| = 1`, angle symmetry, `R·N = −D·N`); BeamSimulator fixtures (periscope with exact hand-computed endpoints, max-bounce cutoff, absorber stop, receiver-hit, determinism via deep-equal of two runs); serialization byte-goldens against `layout.ts`; picking & puzzle state transitions.
- **L1 — GPU↔CPU parity (the linchpin):** debug render mode writes `(primId, t)` per pixel at 64×64 into a storage buffer (buffers avoid the 256-byte `bytesPerRow` texture-readback alignment rules) → `mapAsync` readback → compare vs CPU tracer on identical camera rays over a fixture scene. Pass = primId exact on ≥99% of pixels (silhouette ties excused), `t` within 1e-3 relative. Lands in Feature 04, **stays in the suite forever** as the drift gate for the pairing rule.
- **L2 — Playwright structural smoke (the workhorse):** boot → poll `__mirrorforge.ready` → `frameCount` strictly increases → `errors` empty → zero console errors (explicit allowlist for Vite HMR chatter / favicon 404). Pixel probes are **structural, never exact**: "shadow-region luminance < 0.6 × lit region", "beam midpoint is the brightest pixel in its row", "receiver hue shifts after win". Screenshot decode in-test for early features; `readPixels()` HDR readback from Feature 04 on.
- **L3 — Golden images (regression net only):** exclusively in deterministic debug mode — fixed camera, fixed seed, accumulation off, 1 spp, fixed renderScale, SwiftShader adapter if available — compared at `maxDiffPixelRatio: 0.02`. 2–3 goldens max. If they flake across environments, demote to artifact-only; beauty shots are never golden-diffed.
- **L4 — Agent visual sign-off:** §5.10. The cheapest and most important layer for an agentic build.

**Playwright headless-WebGPU ladder** (walked once in Feature 01, then config frozen): ① bundled Chromium, new headless, `--enable-unsafe-webgpu` → ② add `--enable-features=Vulkan` → ③ `channel: 'chrome'` (real Chrome is installed at `C:\Program Files\Google\Chrome\Application\chrome.exe`) → ④ `--use-webgpu-adapter=swiftshader` (slow but deterministic — the right adapter for goldens regardless) → ⑤ `headless: false` (guaranteed on this real-GPU Windows box). A failing rung must be *diagnosable*: the app renders "WebGPU unavailable: <reason>" and sets `errors`, so the smoke test reports why instead of timing out on a blank canvas.

## 11. Risk register (ranked by probability of blocking)

| # | Risk | Mitigation | Owned by |
|---|---|---|---|
| 1 | Headless WebGPU under Playwright unavailable | Ladder §10; headed fallback bounds damage at "e2e runs headed locally" | F01 |
| 2 | WGSL struct alignment → silent garbage scene | vec4-only structs, 80-byte record, `layout.ts`, byte-golden test, parity backstop | F04 |
| 3 | Silent shader/pipeline failures (black screen, no exception) | `createShaderModuleChecked`, error scopes, `errors[]` asserted empty everywhere | F01/F03 |
| 4 | Storage-texture format rules break naive pipeline | rgba16float write-only + storage-buffer accumulator + mandatory blit (pre-decided §3) | F03/F07 |
| 5 | Perf cliff (3 G tests/frame worst case) | Budget §9; fps floor measured at F07, not at polish | F07 |
| 6 | Resize/DPR: bind group references destroyed texture | Single debounced `onResize` owning every size-dependent resource; tested | F05 |
| 7 | f32 precision: acne, slab NaN, parity false-fails | EPS policy §5.3, robust slab, relative tolerance | F02/F04 |
| 8 | Y-flip / coordinate convention errors | Convention fixed once §6; asymmetric F03 test scene + flip-detecting probe pair | F03 |
| 9 | Accumulation/RNG bugs (no-op accumulation, banding, ghost beams) | PCG(pixel, frame); behavior tests (convergence, reset-on-nudge); beam updates bump `sceneVersion` | F07/F08 |
| 10 | CPU↔WGSL intersection drift under "quick fixes" | Pairing rule §5.4 + permanent parity spec | all |
| — | Vite/TS plumbing (`?raw` types, HMR double-RAF) | `wgsl.d.ts`, `@webgpu/types` in tsconfig, `import.meta.hot.dispose` cancels RAF | F01 |
| — | Scope creep (post bloom, ECS, mesh loading, extra levels) | Stretch-goal quarantine: nothing outside feature files without a new feature file | all |

Also: no reliance on `timestamp-query` (perf overlay uses JS rolling frame-time averages; GPU timestamps only if the feature exists), no `shader-f16`, workgroup size 8×8 = 64 invocations (under every baseline limit), ≤4 bind groups.

## 12. Build rules (the implementing agent's contract)

Feature 01 copies these into the repo-root `CLAUDE.md` so every build session loads them:

1. Implement **one feature file at a time, in numeric order**. Read the feature file fully before writing code. No code before the feature's checklist is understood.
2. A feature is done only when **`npm run verify` is green** AND the artifact PNG has been visually reviewed against "Expected visible result" (Read the file; compare; state what you see).
3. After each feature: summarize what changed, update the feature's checkbox status, commit (if repo is git-initialized) with the feature number in the message.
4. **Pairing rule** (§5.4): `core/intersect.ts` ↔ WGSL intersection block change together + parity spec re-run. Never one without the other.
5. **No `vec3` or bare scalars in GPU-visible structs.** All byte offsets live in `gpu/layout.ts` only.
6. **No new runtime dependencies, ever.** Dev-dep whitelist is closed (§2).
7. No new rendering features while the suite is red. Fix first.
8. Every shader module goes through `createShaderModuleChecked()`; compilation must be clean.
9. `src/math` and `src/core` stay free of DOM/GPU/WGSL imports (vitest purity).
10. Respect the budget: workgroup 8×8, ≤80 prims, no staging rings, no timestamp-query dependence, no post-bloom (stretch only).
11. If a feature turns out too big mid-flight, split at the seam noted in its file — do not silently defer acceptance criteria.
12. When debugging visuals, switch debug render modes (§5.6) before changing math.

## 13. Feature index

| # | File | Milestone | Title | Depends on |
|---|------|-----------|-------|------------|
| 01 | [features/01 - scaffold-webgpu-boot-verification-harness.md](./features/01%20-%20scaffold-webgpu-boot-verification-harness.md) | M0 | Scaffold, WebGPU boot & verification harness | — |
| 02 | [features/02 - math-library-and-cpu-ray-kernel.md](./features/02%20-%20math-library-and-cpu-ray-kernel.md) | M1 | Math library & CPU ray-intersection kernel | 01 |
| 03 | [features/03 - first-ray-traced-image.md](./features/03%20-%20first-ray-traced-image.md) | M2 | First ray-traced image (compute → blit) | 02 |
| 04 | [features/04 - scene-buffer-and-gpu-cpu-parity.md](./features/04%20-%20scene-buffer-and-gpu-cpu-parity.md) | M3 | Scene storage buffer & GPU/CPU parity | 03 |
| 05 | [features/05 - orbit-camera-input-resize.md](./features/05%20-%20orbit-camera-input-resize.md) | M4 | Orbit camera, input & resize/DPR | 04 |
| 06 | [features/06 - materials-lighting-shadows.md](./features/06%20-%20materials-lighting-shadows.md) | M5 | Materials, direct lighting & shadows | 05 |
| 07 | [features/07 - reflections-fresnel-accumulation.md](./features/07%20-%20reflections-fresnel-accumulation.md) | M6 | Reflection bounces, Fresnel & progressive accumulation | 06 |
| 08 | [features/08 - beam-simulator-and-emissive-beams.md](./features/08%20-%20beam-simulator-and-emissive-beams.md) | M7 | Beam simulator & emissive beam rendering | 07 |
| 09 | [features/09 - picking-mirror-rotation-puzzle.md](./features/09%20-%20picking-mirror-rotation-puzzle.md) | M8 | Picking, mirror rotation & playable puzzle | 08 |
| 10 | [features/10 - debug-overlay-presets-polish-acceptance.md](./features/10%20-%20debug-overlay-presets-polish-acceptance.md) | M9 | Debug overlay, presets, polish & acceptance | 09 |

## 14. Final acceptance checklist (the demo is done when…)

- [ ] `npm run verify` fully green (typecheck + all unit + all e2e including the acceptance spec).
- [ ] App boots in Chrome with zero console errors; unsupported browsers get the explanation screen.
- [ ] Orbit, zoom, select, rotate, reset all work by mouse/keyboard.
- [ ] Mirror-in-mirror reflections clearly visible; holding still visibly refines the image (soft shadows).
- [ ] Glowing beam zigzags between mirrors and is visible **inside the reflections**.
- [ ] Rotating mirrors to the solution lights the receiver, shifts beam color, shows the win banner; reset restores the initial state.
- [ ] ≥30 fps at renderScale 1.0 on the dev machine; presets change fps measurably.
- [ ] Debug overlay shows fps/frameMs/accumFrames/primCount/bounces/renderScale and a render-mode switcher.
- [ ] `artifacts/` contains the per-feature screenshot gallery (f01–f10) suitable for the video.
- [ ] README documents controls, scripts, architecture map, and the Playwright ladder outcome.

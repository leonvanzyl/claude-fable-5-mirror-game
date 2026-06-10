# MirrorForge — Build Rules (the implementing agent's contract)

Source of truth: `plans/mirrorforge-vertical-slice/REQUIREMENTS.md` and the
feature files in `plans/mirrorforge-vertical-slice/features/`. Read the active
feature file fully before writing code.

## Rules (REQUIREMENTS §12 — binding on every session)

1. Implement **one feature file at a time, in numeric order**. Read the feature
   file fully before writing code. No code before the feature's checklist is
   understood.
2. A feature is done only when **`npm run verify` is green** AND the artifact
   PNG has been visually reviewed against "Expected visible result" (Read the
   file; compare; state what you see).
3. After each feature: summarize what changed, update the feature's checkbox
   status, commit with the feature number in the message.
4. **Pairing rule** (§5.4): `src/core/intersect.ts` ↔ WGSL intersection block
   change together + parity spec re-run. Never one without the other.
5. **No `vec3` or bare scalars in GPU-visible structs.** All byte offsets live
   in `src/gpu/layout.ts` only.
6. **No new runtime dependencies, ever.** Dev-dep whitelist is closed:
   `typescript`, `vite`, `vitest`, `@playwright/test`, `@webgpu/types`.
7. No new rendering features while the suite is red. Fix first.
8. Every shader module goes through `createShaderModuleChecked()`; compilation
   must be clean.
9. `src/math` and `src/core` stay free of DOM/GPU/WGSL imports (vitest purity).
10. Respect the budget: workgroup 8×8, ≤80 prims, no staging rings, no
    timestamp-query dependence, no post-bloom (stretch only).
11. If a feature turns out too big mid-flight, split at the seam noted in its
    file — do not silently defer acceptance criteria.
12. When debugging visuals, switch debug render modes (§5.6) before changing
    math.

## Folder map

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
  artifacts/                 # per-feature screenshots + state dumps (gitignored, kept locally)
  plans/mirrorforge-vertical-slice/   # requirements + feature files
```

## npm scripts

`dev` (vite) · `build` · `preview` · `test` (vitest run) · `e2e` (playwright
test) · **`verify` = `tsc --noEmit && vitest run && playwright test`** — the
done-criteria gate for every feature.

## Key global contracts (full text in REQUIREMENTS §5)

- Entity flags: `MIRROR=1, EMITTER=2, RECEIVER=4, PICKABLE=8, BEAM_SEGMENT=16, SELECTED=32`.
- Epsilons in `src/core/constants.ts`, mirrored verbatim in `common.wgsl`;
  parity tolerance is relative ~1e-3, never equality; normals flipped so
  `dot(N, rayDir) < 0`.
- Bind groups: 0 = frame/camera · 1 = scene/materials/lights · 2 = output targets.
- Debug render modes: 0 beauty · 1 normals · 2 prim-ID · 3 hit-t · 4 albedo · 5 direct light.
- `window.__mirrorforge` hook shape is fixed (§5.7); every e2e asserts `errors` empty.
- Every feature's e2e saves `artifacts/fNN-<name>.png` + `fNN-state.json`.

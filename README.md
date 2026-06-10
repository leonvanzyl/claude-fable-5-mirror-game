# MirrorForge

A browser-native mini game engine and playable reflection-puzzle demo,
rendered with **full-scene compute-shader ray tracing in WGSL** (WebGPU). No
runtime dependencies — the math library, renderer, scene system, input,
gameplay, and tooling are all built here.

> A dim reflective chamber. A beam fires from an emitter and stops on a wall.
> Click the mirrors, rotate them, and guide the beam to the dark receiver.
> When it lands: light floods the disc, the beam turns green — solved.

## Running

```sh
npm install        # dev deps only: typescript, vite, vitest, @playwright/test, @webgpu/types
npx playwright install chromium

npm run dev        # vite dev server (http://localhost:5173)
npm run build      # production build
npm run preview    # serve the build (http://localhost:4173)

npm test           # vitest unit suites (math, intersect, beam, picking, …)
npm run e2e        # playwright e2e (builds + serves automatically)
npm run verify     # tsc --noEmit && vitest run && playwright test  ← the gate
```

> **Note:** the e2e suite builds and serves on port **4173** with
> `reuseExistingServer: false` (a stale server must never serve an old
> build). If a leftover `vite preview` holds that port, the e2e leg fails
> with a port-in-use error — close it first.

Requires a WebGPU-capable browser (latest Chrome/Edge). Unsupported browsers
get a screen explaining exactly why.

## Controls

| Input | Action |
|---|---|
| drag | orbit the camera |
| wheel | zoom |
| click a mirror | select it (pulsing tint) |
| drag on the selected mirror / `Q`,`E` | rotate it (the beam updates live) |
| `R` / reset button | reset the puzzle |
| `` ` `` (backtick) | engineer's overlay: fps, accumulation, render modes, presets |

## Architecture (one screen)

```
src/
  main.ts                boot, wiring, RAF loop, game wiring
  math/                  vec3 · mat4 · quat · scalar      (pure, zero imports)
  core/                  ray · intersect · reflect · constants
                         ── THE CPU KERNEL: source of truth, mirrored line-by-line in WGSL
  gpu/                   GpuContext · ShaderComposer (checked shader modules)
                         layout.ts (every TS↔WGSL byte offset) · SceneBuffer
    pipelines/           TracePipeline · BlitPipeline
  render/                Renderer (resize/DPR owner, presets) · Accumulator
  scene/                 Scene registry · Entity (flags) · Material · OrbitCamera
  input/                 InputManager (pointer capture, wheel, click-slop)
  game/                  BeamSimulator (deterministic CPU gameplay beam)
                         PickingSystem · MirrorController · PuzzleSystem
  levels/                level1 (the game) · devChamber + fixtures (test scenes)
  ui/                    Hud · DebugOverlay · UnsupportedScreen   (DOM, not GPU)
  debug/                 hook (window.__mirrorforge) · parity (GPU↔CPU gate)
  shaders/               common.wgsl · trace.wgsl · parity.wgsl · blit.wgsl
```

**Pipeline:** compute trace (8×8 workgroups, ≤80 analytic prims, iterative
bounce loop with Schlick Fresnel) → rgba16float write-only storage texture →
progressive accumulation in a storage **buffer** (running mean while idle,
frozen RNG while moving) → fullscreen-triangle blit (ACES tonemap + gamma +
vignette/grain). The gameplay beam is a separate deterministic CPU trace whose
segments are injected as emissive capsules with an analytic glow term — so the
beam shows up *inside reflections*.

**The pairing rule:** `src/core/intersect.ts` and the WGSL intersection block
change together, always, enforced by a permanent 64×64 GPU↔CPU parity spec
(primId ≥99% agreement, t within 1e-3 relative).

## Playwright headless-WebGPU ladder (outcome)

Rung ① won on this Windows 11 machine: bundled Chromium (`channel:
'chromium'`, new headless) with `--enable-unsafe-webgpu` acquires a hardware
D3D adapter. Documented and frozen in `playwright.config.ts`. Rungs ②–⑤
(Vulkan flag, real Chrome, SwiftShader, headed) were not needed.

## Performance (measured on the dev machine)

- Floor required by REQUIREMENTS §9: **≥30 fps at renderScale 1.0** — measured
  **~144 fps** while actively tracing at 1280×720 × scale 1.0 (vsync-capped;
  the tracer does not saturate this machine's frame budget).
- Presets (live, no shader recompile): low 0.5×/2–4 bounces · medium (default)
  0.75×/3–6 · high 1.0×/4–6. On fast machines all presets sit at the vsync
  ceiling, so the visible effect is resolution/bounce depth, not fps.
- Idle accumulation caps at 256 samples, then **all GPU work stops** until
  something changes.
- Post-process bloom (stretch goal): **skipped** — the analytic in-trace glow
  covers the beam halo, and bloom would add a pipeline for marginal gain.

## Verification spine

`window.__mirrorforge` exposes `ready/frameCount/fps/frameMs/accumFrames/
errors`, `dump()` (camera, primCount, beam path, puzzle state, …),
`runParityCheck()`, `readPixels()` (pre-tonemap HDR), `setRenderMode()`,
`setRenderScale()`, `setMirrorAngle()`, `resetPuzzle()`. Every e2e spec
asserts `errors` is empty; GPU failures (validation, device-lost, shader
compile) are funneled there with file:line-translated messages.

## Artifact gallery (`artifacts/`, regenerated by the e2e suite)

| File | Milestone |
|---|---|
| `f01-boot.png` | WebGPU boots — hue-cycle clear |
| `f03-first-image.png` | first traced image (normals view) |
| `f04-all-primitives.png` | all six analytic primitives |
| `f05-orbit.png` | orbit camera (post-drag viewpoint) |
| `f06-lit-chamber.png` | materials, shadows, emissive key light |
| `f07-reflections.png` | mirror wall + chrome sphere, mirror-in-mirror |
| `f08-beam.png` | the beam, glowing, visible inside reflections |
| `f09-playing.png` / `f09-won.png` | the playable puzzle and the win |
| `f10-final-*.png` | finished demo gallery |

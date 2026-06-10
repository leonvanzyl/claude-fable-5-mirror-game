# Feature 01 — Scaffold, WebGPU Boot & Verification Harness

**Milestone:** M0 · **Depends on:** — · **Gate:** `npm run verify` green + artifact review
**Why first:** the Playwright/headless-WebGPU question is the project's biggest tooling unknown, and the `__mirrorforge` hook is how every later feature self-verifies. Both must exist before any rendering work.

## Goal

A Vite + TypeScript project that acquires a WebGPU device with every error path surfaced, clears the canvas with an animated color, and is fully wired for verification: vitest, Playwright (headless ladder resolved and frozen), the `window.__mirrorforge` hook, and the GPU error funnel.

## Requirements

- [ ] R1. Vite + TS project with **dev deps only**: `typescript`, `vite`, `vitest`, `@playwright/test`, `@webgpu/types`. Zero runtime dependencies.
- [ ] R2. `GpuContext` acquires adapter → device → configures canvas context with `navigator.gpu.getPreferredCanvasFormat()`. Handles: no `navigator.gpu`, `requestAdapter()` null, **adapter OK but `requestDevice()` rejects**, `device.lost`, `uncapturederror`.
- [ ] R3. Unsupported/failed boot renders a styled full-screen message **including the concrete reason**, and pushes the reason to `__mirrorforge.errors` (failures must be diagnosable from a test, never a silent blank canvas).
- [ ] R4. RAF render loop clears the canvas with a slowly hue-cycling color — deliberately animated and never black, so "black = broken" stays unambiguous for the whole project.
- [ ] R5. `window.__mirrorforge` v1: `ready`, `frameCount`, `fps`, `frameMs`, `errors[]` (full contract: REQUIREMENTS §5.7).
- [ ] R6. GPU error funnel per REQUIREMENTS §5.8 (the `createShaderModuleChecked` helper can land with the first real shader in Feature 03, but `uncapturederror` + `device.lost` wiring lands now).
- [ ] R7. Playwright configured; **headless ladder walked until a smoke test passes; winning rung documented and frozen** in `playwright.config.ts` comments.
- [ ] R8. npm scripts: `dev`, `build`, `preview`, `test`, `e2e`, `verify` (REQUIREMENTS §5.9).
- [ ] R9. Repo-root `CLAUDE.md` created from REQUIREMENTS §12 build rules + folder map.
- [ ] R10. Vite HMR safety: re-executing `main.ts` must not spawn a second RAF loop (`import.meta.hot.dispose` cancels it, or mark entry for full reload).

## Technical implementation

**Files:** `package.json`, `tsconfig.json` (`"types": ["@webgpu/types"]`, strict), `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `index.html` (canvas + DOM overlay root), `src/main.ts`, `src/gpu/GpuContext.ts`, `src/ui/UnsupportedScreen.ts`, `src/debug/hook.ts`, `src/types/wgsl.d.ts` (`declare module '*.wgsl?raw'` — needed from Feature 03, costs nothing now), `tests/unit/sanity.test.ts`, `tests/e2e/smoke.spec.ts`, `CLAUDE.md`.

**Steps:**
1. Scaffold package/configs/scripts. `playwright.config.ts` uses `webServer` running `vite build && vite preview` (deterministic built app) — a dev-server project variant can come later if loop speed warrants.
2. `GpuContext.init()`: async acquisition with the R2 error paths; canvas `configure({ format: getPreferredCanvasFormat(), … })`; attach `uncapturederror` + `device.lost` → `hook.errors`.
3. `hook.ts`: create `window.__mirrorforge` before async boot starts so tests can poll it even when boot fails; fps/frameMs as rolling averages over ~30 frames.
4. RAF loop in `main.ts`: per-frame `beginRenderPass` with a clear color cycling hue over ~10 s; `frameCount++`.
5. Smoke spec: load page → poll `ready === true` (or a populated `errors` → fail with its contents) → assert `frameCount` strictly increases across 500 ms → assert `errors` empty → assert no `console.error`/`pageerror` (allowlist: Vite HMR chatter, favicon 404) → screenshot to `artifacts/f01-boot.png` → **decode the PNG in-test and assert the center pixel is non-black**.
6. Walk the Playwright ladder (REQUIREMENTS §10) until the smoke spec passes; record the winning rung + date in a comment block; freeze.

**Key decisions / gotchas:**
- The hook exists *before* boot so failure modes are observable.
- `vite preview` port must be fixed and `reuseExistingServer` configured so repeated runs don't collide.
- Keep the clear-color animation cheap — this loop's timing becomes the fps baseline.

## Expected visible result

A full-window canvas smoothly cycling through hues (teal → purple → …). No UI yet. In an unsupported browser: a centered, styled "WebGPU unavailable: <reason>" panel.

## Acceptance criteria

- [ ] `npm run verify` green (typecheck + sanity unit test + smoke e2e).
- [ ] `artifacts/f01-boot.png` exists; center pixel non-black; agent has visually confirmed the hue-cycle frame looks correct.
- [ ] Killing WebGPU (e.g. `--disable-features` flag or override) produces the reason screen and a failing-with-reason smoke run, not a timeout.
- [ ] Playwright ladder outcome documented in `playwright.config.ts`; config frozen.
- [ ] `CLAUDE.md` exists at repo root with the §12 rules.

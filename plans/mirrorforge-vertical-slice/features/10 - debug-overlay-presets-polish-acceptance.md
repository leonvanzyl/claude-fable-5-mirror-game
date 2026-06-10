# Feature 10 — Debug Overlay, Quality Presets, Polish & Acceptance

**Milestone:** M9 · **Depends on:** 09 · **Gate:** acceptance spec green + final artifact gallery review
**This feature ends with the project's single source of "done":** one e2e acceptance spec that walks the entire demo checklist.

## Goal

Production polish: a DOM debug/perf overlay, quality presets, visual polish in the blit pass, the start experience, README — and the final acceptance spec that proves the whole vertical slice end to end.

## Requirements

- [ ] R1. `DebugOverlay` (DOM, toggle with backtick): fps, frameMs, accumFrames, primCount, bounces, renderScale, resolution, puzzle state — **reading exclusively from the same data `__mirrorforge` exposes** (one truth source) — plus a render-mode switcher (modes 0–5) and preset selector. Perf numbers from JS rolling frame-time averages; **no `timestamp-query` dependence** (use it only if the feature happens to exist).
- [ ] R2. Quality presets per REQUIREMENTS §9 (low/medium/high → renderScale 0.5/0.75/1.0, moving bounces 2/3/4, idle bounces 4/6/6) applied live via uniforms — no shader recompile, accumulation reset on switch.
- [ ] R3. Visual polish (cheap, in existing passes only): vignette + subtle film grain in `blit.wgsl`; emissive pulse animation on emitter and on the win-state receiver; beam color/glow tuning; final material palette pass on level 1 (REQUIREMENTS §7 look: dim chamber, bright beam, dark ringed receiver).
- [ ] R4. Start experience: F09's start overlay refined — title "MIRRORFORGE", one-line goal, control glyphs; fades on first interaction.
- [ ] R5. `README.md`: concept, controls, npm scripts, architecture map (one screen), Playwright ladder outcome, performance notes with measured numbers, artifact gallery index.
- [ ] R6. **Acceptance spec** (`tests/e2e/acceptance.spec.ts`): one test that runs the full checklist — boot (zero errors) → fps floor → orbit/zoom → select → programmatic solve → win visuals (brightness probe) → reset → preset switch changes `renderScale` and fps responds. Saves the final gallery shots.
- [ ] R7. Stretch (only if everything above is green and fps headroom exists): post-process bloom as a separate opt-in pass. Otherwise explicitly skipped — note it in README.

## Technical implementation

**Files:** `src/ui/DebugOverlay.ts`, `src/render/Renderer.ts` (presets), `src/shaders/blit.wgsl` (vignette/grain), `src/ui/Hud.ts` (start polish), `README.md`, `tests/e2e/acceptance.spec.ts`.

**Key decisions / gotchas:**
- Film grain must be subtle and **excluded from golden-image captures** (goldens run in deterministic debug mode — keep that switch honored).
- Preset switch + accumulation reset ordering: set knobs → bump versions → next frame is clean.
- Overlay is display-only; it must never become a second state store.

## Expected visible result

The finished demo: dim polished chamber, brilliant glowing beam, mirror-in-mirror reflections, pulsing emitter, a title card on load, a clean win moment — plus a toggleable engineer's overlay showing live numbers, render modes, and presets. The `artifacts/` folder reads as a visual build diary from f01's hue cycle to f10's finished game.

## Acceptance criteria

- [ ] Acceptance spec green, including: zero `errors`, fps ≥ floor at default preset, programmatic solve → won + receiver brightness jump, reset restores initial dump, preset switch reflected in `dump().renderScale` with measurable fps change.
- [ ] Full `npm run verify` green — typecheck, all unit suites (math, intersect, reflect, beam, picking, puzzle, layout goldens), parity spec, all e2e.
- [ ] REQUIREMENTS §14 final checklist walked item by item; every box checked in the feature summary.
- [ ] `artifacts/f10-final-*.png` gallery reviewed by the agent against this file's "Expected visible result".
- [ ] README complete and accurate (commands actually work as written).

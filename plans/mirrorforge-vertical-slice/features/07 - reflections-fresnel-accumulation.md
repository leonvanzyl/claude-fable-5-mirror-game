# Feature 07 — Reflection Bounces, Fresnel & Progressive Accumulation

**Milestone:** M6 · **Depends on:** 06 · **Gate:** `npm run verify` green + **measured fps floor** + artifact review
**This is the signature feature** (the "mirror" in MirrorForge) **and the project's perf cliff** — the fps floor is enforced *here*, not discovered at polish time.

## Goal

Iterative multi-bounce reflection loop with energy-conserving throughput, Schlick Fresnel, mirror/metal materials — and progressive accumulation while idle (jittered AA + area-light sampling → soft shadows converge), resetting instantly on any camera/scene change.

## Requirements

- [ ] R1. Bounce loop in `trace.wgsl` (iterative — WGSL has no recursion): per bounce, shade direct lighting × throughput, then for mirror/metal surfaces continue with `R = D − 2·dot(D,N)·N` from `hit + N·EPS_OFFSET`, `throughput *= F` (Schlick: `F0 = 0.04` dielectric, `F0 = albedo` metal). Early-out when throughput is negligible or on diffuse hit.
- [ ] R2. Quality split (REQUIREMENTS §9): **moving = 1 spp, 3 bounces, frozen RNG seed** (stably aliased, never crawling); **idle = jittered AA + area-light sampling, 6 bounces, accumulate to 256 frames then pause dispatching entirely**.
- [ ] R3. RNG: PCG hash seeded by `(pixelIndex, frameIndex)` — frame-varying while accumulating (a non-varying seed makes accumulation a silent no-op; this exact bug is why the convergence test exists).
- [ ] R4. Accumulator (`src/render/Accumulator.ts` + new accum pass or fold into trace): **`array<vec4f>` storage buffer** — NOT a read-write storage texture (core WebGPU allows read_write only for `r32*` formats; REQUIREMENTS §3). Running mean `acc = (acc·n + sample)/(n+1)`; blit reads the mean.
- [ ] R5. Dirty plumbing: any `cameraVersion`/`sceneVersion` bump (or resize) → `accumFrames = 0`. Hook exposes `accumFrames`.
- [ ] R6. Mirror materials on chamber wall + one sphere; mirror-in-mirror visible from the default viewpoint.
- [ ] R7. First deterministic golden image (REQUIREMENTS §10 L3): fixed camera, fixed seed, accumulation off, 1 spp, fixed renderScale; `maxDiffPixelRatio: 0.02`; demote to artifact-only if it flakes.

## Technical implementation

**Files:** `src/shaders/{common,trace,blit}.wgsl`, `src/render/{Renderer,Accumulator}.ts`, quality-knob plumbing (bounce counts, spp, idle detection), `tests/e2e/{reflections,accumulation,golden}.spec.ts`.

**Key decisions / gotchas:**
- Idle detection = "no version bump for N ms", not "no input events".
- Watch for RNG correlation banding (weak hash mixing) — PCG with both pixel and frame folded in.
- The loop must cap at uniform-supplied `maxBounces` so presets (F10) need no shader recompile.
- **Perf budget enforcement:** measure fps via the hook at renderScale 1.0 on the dev machine. If < 30 fps: reduce default renderScale / moving bounces *now* and record the numbers — do not defer.

## Expected visible result

Mirror wall and chrome sphere reflecting the chamber **and each other** (recursive). While the camera holds still the image visibly refines over ~1–2 s (shadow edges soften, aliasing melts away); the instant the camera moves it snaps back to the crisp 1-spp image with zero ghosting.

## Acceptance criteria

- [ ] e2e: `accumFrames` increments while idle; resets to 0 on a synthetic camera nudge.
- [ ] e2e convergence: mean absolute pixel diff between consecutive captures *decreases* from early accumulation (~frame 5) to late (~frame 60).
- [ ] Golden spec passes (or is documented as demoted with reason).
- [ ] Mirror-in-mirror clearly visible in `artifacts/f07-reflections.png` (agent visual check).
- [ ] **Hook-reported fps ≥ 30 at renderScale 1.0** on the dev machine, recorded in the feature summary.
- [ ] `npm run verify` green.

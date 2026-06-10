# Feature 08 — Beam Simulator & Emissive Beam Rendering

**Milestone:** M7 · **Depends on:** 07 · **Gate:** `npm run verify` green + artifact review
**Architecture seam:** gameplay truth is **CPU and deterministic**; the renderer only *displays* it. The simulator consumes `core/intersect` + `core/reflect` directly — **never a private copy** (pairing rule, REQUIREMENTS §5.4).

## Goal

The deterministic gameplay beam: emitter → nearest hit → reflect on MIRROR-flagged prims → stop on anything else → receiver detection — rendered as emissive capsules injected into the GPU scene, glowing via the analytic in-trace glow term, visible inside reflections.

## Requirements

- [ ] R1. `BeamSimulator.simulate(scene, emitter) → { segments: [start, end][], hitReceiver: boolean, terminal: 'absorbed'|'receiver'|'maxBounce'|'escaped' }`. Reflect only on `MIRROR` flag; ≤16 segments; epsilon offsets from shared constants; **receiver hit = the nearest-hit primitive IS the receiver** (single code path — no proximity heuristics to drift).
- [ ] R2. Re-simulation **only on scene mutation** (mirror rotated, reset), never per frame. Each re-sim updates beam capsules and bumps `sceneVersion` (forgetting this bump = ghost beams in accumulation — explicitly tested).
- [ ] R3. Beam rendering: reserved 16-capsule tail region in the scene buffer (allocated in `layout.ts` since F04); partial `queue.writeBuffer` at that offset; capsule radius ~0.03 world units; emissive beam material; unused slots zeroed/degenerate.
- [ ] R4. **Analytic glow** in `trace.wgsl` (REQUIREMENTS §3): per pixel, add `k/(1 + d²)` falloff by distance from the view ray to each active beam segment — cheap (≤16 segments), and the glow appears in reflections. **No post-process bloom** (stretch goal only, F10).
- [ ] R5. `src/levels/level1.ts` v0: the real chamber geometry with emitter + receiver + mirrors at initial angles **staged so the beam visibly misses** (gameplay arrives in F09).
- [ ] R6. Hook additions: `dump().beam = { segments, hitReceiver }`.

## Technical implementation

**Files:** `src/game/BeamSimulator.ts`, `src/gpu/SceneBuffer.ts` (beam-slot writes), `src/levels/level1.ts`, `src/shaders/trace.wgsl` (glow term), `src/scene/*` (emitter/receiver entities), `tests/unit/beam.test.ts`, `tests/e2e/beam.spec.ts`.

**Key decisions / gotchas:**
- The two-mirror **periscope fixture** (F02's `fixtures.ts`) is the canonical unit test: hand-computed exact endpoint coordinates, asserted to f64 precision.
- Beam capsule endpoints should be shortened a hair (`EPS_OFFSET`) at mirror contact points so the capsule doesn't z-fight or self-shadow the mirror surface.
- Glow strength `k` tuned so beams read clearly without blowing out the tonemap.

## Expected visible result

A brilliant glowing beam fires from the emitter, zigzags off any mirrors in its initial path, and terminates on a wall (missing the dark receiver). The beam and its glow are clearly visible **in the mirror wall's reflection** — the design's money shot. Holding still, the glow refines with accumulation.

## Acceptance criteria

- [ ] Unit: periscope fixture endpoints exact; max-bounce cutoff at 16; absorber termination; `hitReceiver` true/false cases; determinism (two runs → deep-equal segments).
- [ ] e2e: `dump().beam.segments` endpoints match the level's expected initial path (±1e-3); a beam-midpoint pixel is the brightest in its row (structural probe); rotating nothing → beam dump stable across frames (no per-frame re-sim).
- [ ] Ghost-beam regression: after a programmatic mirror change, old beam path leaves no residue once accumulation resets.
- [ ] `artifacts/f08-beam.png` shows the beam **inside a reflection**; agent confirms visually.
- [ ] `npm run verify` green.

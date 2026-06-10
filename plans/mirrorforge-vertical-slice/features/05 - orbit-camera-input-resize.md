# Feature 05 — Orbit Camera, Input & Resize/DPR

**Milestone:** M4 · **Depends on:** 04 · **Gate:** `npm run verify` green + artifact review
**Hidden deliverable:** the `cameraVersion`/`sceneVersion` dirty counters that Feature 07's accumulator consumes — plumb them now so accumulation reset is trivial later.

## Goal

Interactive diorama: drag to orbit, wheel to zoom, correct resize/devicePixelRatio handling with a single owner for all size-dependent GPU resources, and the internal `renderScale` decoupling internal resolution from canvas size.

## Requirements

- [x] R1. `OrbitCamera`: spherical coordinates (azimuth, elevation, distance) around a target; clamped pitch (no pole flip); min/max zoom; derives position + forward/right/up basis + view matrix; bumps `cameraVersion` on any change.
- [x] R2. `InputManager`: pointer events with pointer capture (drag continues outside canvas), wheel zoom with sane scaling, no context-menu interference; pluggable so Feature 09 can add click-pick and mirror-drag without rework.
- [x] R3. Resize path: `ResizeObserver` using `devicePixelContentBoxSize` (fallback to `contentBoxSize × dpr`), debounced; **one `onResize` function owns** reallocation of the storage texture (+ accumulation buffer when it exists) **and rebuilds every dependent bind group**. The classic crash — submitting a bind group that references a destroyed texture — must be impossible by construction.
- [x] R4. `renderScale` introduced: effective internal resolution = canvas px × `min(devicePixelRatio, 1.5)` × renderScale (default per REQUIREMENTS §9). Hook `dump()` reports `resolution` and `renderScale`.
- [x] R5. Camera uniform rewritten via `queue.writeBuffer` every frame (<300 B — a non-issue; no staging machinery).
- [x] R6. Hook additions: `dump().camera = {azimuth, elevation, dist}`.

## Technical implementation

**Files:** `src/scene/OrbitCamera.ts`, `src/input/InputManager.ts`, `src/render/Renderer.ts` (resize ownership, renderScale), `src/debug/hook.ts` (camera dump), `tests/unit/orbit-camera.test.ts`, `tests/e2e/orbit-resize.spec.ts`.

**Key decisions / gotchas:**
- Elevation clamp ±~85° avoids basis degeneracy at the poles.
- Debounce resize (~100 ms) but also reset accumulation counters on resize (forward-wired for F07).
- Wheel deltas differ across OS/browser modes (`deltaMode`) — normalize.

## Expected visible result

Dragging smoothly orbits the mock chamber; wheel zooms toward the target; resizing the window keeps the image crisp (no blur from DPR mismatch) and never crashes or leaks errors.

## Acceptance criteria

- [x] Unit: azimuth/elevation/distance → expected eye position; view-matrix orthonormality; clamps honored.
- [x] e2e: synthetic drag changes `dump().camera.azimuth` AND before/after screenshots differ by more than a noise threshold; wheel changes `dist`.
- [x] e2e: viewport resize → no errors, `dump().resolution` reflects the new internal size, frame loop continues.
- [x] `artifacts/f05-orbit.png` (post-drag viewpoint) reviewed.
- [x] `npm run verify` green.

# Feature 09 — Picking, Mirror Rotation & Playable Puzzle

**Milestone:** M8 · **Depends on:** 08 · **Gate:** `npm run verify` green + programmatic-solve e2e + artifact review
**Split seam (use it if this runs long):** 09a = picking + rotation with live beam; 09b = puzzle state + HUD + win/reset. Do not silently defer acceptance criteria — split formally instead.

## Goal

The complete play loop: click to select a mirror → rotate it (drag or Q/E) → beam re-simulates live → beam hits receiver → win state with clear feedback → reset restores the initial level.

## Requirements

- [x] R1. `PickingSystem`: screen point → world ray via the camera basis math (same formula as shader ray-gen, REQUIREMENTS §6) → `nearestHit` over `PICKABLE`-flagged prims (reusing the F02 kernel — no new intersection code) → entity id or null.
- [x] R2. `MirrorController`: selected mirror rotates with **one DOF — yaw about world-Y**, continuous (no snapping); horizontal drag and Q/E keys; sensitivity tuned so a full drag across the canvas ≈ 180°; every change → quaternion update → `BeamSimulator` re-sim → beam slots rewrite → `sceneVersion++`.
- [x] R3. Selection feedback: `SELECTED` flag bit set on the picked entity; the shader adds a **pulsing emissive tint** to flagged prims (screen-space outlines are awkward in a pure ray tracer — don't attempt them). Clicking empty space deselects.
- [x] R4. `PuzzleSystem`: state machine `playing → won` driven solely by `BeamSimulator.hitReceiver`; on win — receiver emissive ramps up, beam color shifts, HUD banner; further mirror input locked until reset.
- [x] R5. HUD (`src/ui/Hud.ts`, DOM): start overlay (title + control hints, dismiss on first interaction), minimal in-game hint line, win banner, reset button. `R` key + button → full level reset (mirror angles, selection, puzzle state, accumulation).
- [x] R6. `level1.ts` finalized: solution requires 2–3 bounces; receiver disc radius gives a few degrees of tolerance; `solutionYaw` values recorded in the level def **for tests**.
- [x] R7. Hook additions: `dump().puzzleState`, `dump().selectedEntityId`, `setMirrorAngle(id, radians)`, `resetPuzzle()`.

## Technical implementation

**Files:** `src/game/{PickingSystem,MirrorController,PuzzleSystem}.ts`, `src/ui/Hud.ts`, `src/input/InputManager.ts` (click vs drag disambiguation: pointer-move threshold), `src/levels/level1.ts`, `src/debug/hook.ts`, `tests/unit/{picking,puzzle}.test.ts`, `tests/e2e/puzzle.spec.ts`.

**Key decisions / gotchas:**
- Click vs orbit-drag vs mirror-rotate-drag disambiguation: pointer-down on a picked mirror = rotate-drag; pointer-down elsewhere = orbit; movement < threshold = click. Get this state machine right in `InputManager` — it's the main feel risk.
- Win check runs after every re-sim (not per frame).
- Reset must also restore camera? **No** — keep camera where the player put it; reset only puzzle state (less disorienting).

## Expected visible result

Clicking a mirror makes it pulse; dragging rotates it while the beam zigzag updates live every frame of the drag; lining it up on the receiver floods the receiver with light, shifts the beam color, and shows "SOLVED ✦" with a reset button; reset returns the mirrors to their starting angles with the beam missing again.

## Acceptance criteria

- [x] Unit: picking (known camera + screen point → expected entity id, including a miss case); puzzle state transitions (`playing→won`, locked input, reset→`playing`).
- [x] e2e **programmatic solve**: `setMirrorAngle(id, solutionYaw)` for each mirror → `dump().puzzleState === 'won'` AND receiver-region pixel brightness jumps vs pre-solve capture.
- [x] e2e **real-input solve** (one slower test): synthetic pointer click on a mirror → `selectedEntityId` set → drag to solution → won.
- [x] e2e reset: after win, reset → `dump()` deep-matches the initial state dump (camera excluded).
- [x] `artifacts/f09-won.png` (win state) + `artifacts/f09-playing.png` reviewed.
- [x] `npm run verify` green.

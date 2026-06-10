/**
 * Boot, wiring, and RAF loop ownership.
 *
 * The hook is created BEFORE async boot so failure modes are observable from
 * tests. Feature 09: the complete play loop — pick, rotate, live beam, win,
 * reset. `?scene=dev` loads the dev chamber for the engine test suite.
 */
import { createHook, FrameTimer, type MirrorForgeDump } from './debug/hook'
import { ParityHarness } from './debug/parity'
import { beamDisplaySegments, simulateBeam, type BeamResult } from './game/BeamSimulator'
import { MirrorController } from './game/MirrorController'
import { pickEntity } from './game/PickingSystem'
import { PuzzleSystem } from './game/PuzzleSystem'
import { GpuContext } from './gpu/GpuContext'
import { InputManager } from './input/InputManager'
import { buildDevChamber, DEV_CAMERA } from './levels/devChamber'
import { buildLevel1, type LevelData } from './levels/level1'
import { vec3 } from './math/vec3'
import { Renderer, type PresetName } from './render/Renderer'
import { OrbitCamera, orbitFromLookAt } from './scene/OrbitCamera'
import { DebugOverlay } from './ui/DebugOverlay'
import { Hud } from './ui/Hud'
import { showUnsupportedScreen } from './ui/UnsupportedScreen'

const hook = createHook()

const ORBIT_SENSITIVITY = 0.005 // radians per pixel
const WHEEL_ZOOM_RATE = 0.0015 // zoom factor per wheel-pixel
const KEY_ROTATE_STEP = 0.035 // radians per Q/E keydown (with repeat)

// Win-state material targets (restored on reset).
const RECEIVER_WIN_EMISSIVE = { color: vec3(0.35, 1.0, 0.5), strength: 20 }
const BEAM_WIN_EMISSIVE = { color: vec3(0.3, 1.0, 0.45), strength: 14 }

let rafId = 0
let disposeBoot: (() => void) | null = null

async function boot(): Promise<void> {
  const canvas = document.getElementById('canvas') as HTMLCanvasElement | null
  const overlay = document.getElementById('overlay')
  if (!canvas || !overlay) {
    hook.errors.push('boot failed: #canvas/#overlay element not found')
    return
  }

  // Scene selection: level1 (the game) by default; dev chamber for the
  // engine test suite.
  const useDevScene = new URLSearchParams(window.location.search).get('scene') === 'dev'
  let level: LevelData | null = null
  let scene
  let camera: OrbitCamera
  if (useDevScene) {
    scene = buildDevChamber()
    camera = orbitFromLookAt(DEV_CAMERA.position, DEV_CAMERA.target, DEV_CAMERA.fovY)
  } else {
    level = buildLevel1()
    scene = level.scene
    camera = new OrbitCamera(
      level.camera.azimuth,
      level.camera.elevation,
      level.camera.dist,
      level.camera.target,
      level.camera.fovY,
    )
  }

  let gpu: GpuContext
  let renderer: Renderer
  let parity: ParityHarness
  try {
    gpu = await GpuContext.init(canvas, hook.errors)
    renderer = await Renderer.create(gpu, scene, camera, hook.errors)
    parity = await ParityHarness.create(gpu.device, hook.errors)
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e)
    hook.errors.push(reason)
    showUnsupportedScreen(reason)
    return
  }

  renderer.attachCanvas(canvas)

  // --- Game systems (level scenes only) ---------------------------------------
  const puzzle = new PuzzleSystem()
  let beamResult: BeamResult | null = null
  let hud: Hud | null = null
  let controller: MirrorController | null = null

  // Original material values mutated by the win effects (for reset).
  const receiverMat = level ? scene.materials[scene.get(level.receiver.entityId)!.materialIdx]! : null
  const beamMat = level ? scene.materials[level.beamMaterialIdx]! : null
  const initialReceiverEmissive = receiverMat
    ? { color: { ...receiverMat.emissive }, strength: receiverMat.emissiveStrength }
    : null
  const initialBeamEmissive = beamMat
    ? { color: { ...beamMat.emissive }, strength: beamMat.emissiveStrength }
    : null

  const applyWinEffects = (): void => {
    if (!receiverMat || !beamMat) return
    receiverMat.emissive = RECEIVER_WIN_EMISSIVE.color
    receiverMat.emissiveStrength = RECEIVER_WIN_EMISSIVE.strength
    beamMat.emissive = BEAM_WIN_EMISSIVE.color
    beamMat.emissiveStrength = BEAM_WIN_EMISSIVE.strength
    scene.bumpVersion()
    hud?.showWin()
  }

  const clearWinEffects = (): void => {
    if (!receiverMat || !beamMat || !initialReceiverEmissive || !initialBeamEmissive) return
    receiverMat.emissive = { ...initialReceiverEmissive.color }
    receiverMat.emissiveStrength = initialReceiverEmissive.strength
    beamMat.emissive = { ...initialBeamEmissive.color }
    beamMat.emissiveStrength = initialBeamEmissive.strength
    scene.bumpVersion()
    hud?.hideWin()
  }

  // Re-simulated ONLY on scene mutation, never per frame. Win check runs
  // after every re-sim (F09 R4).
  const resimulateBeam = (): void => {
    if (!level) return
    beamResult = simulateBeam(
      { prims: scene.primitives(), flags: scene.entities.map((e) => e.flags) },
      level.emitter.origin,
      level.emitter.dir,
      level.maxBounces,
    )
    renderer.setBeam(beamDisplaySegments(beamResult), level.beamMaterialIdx)
    scene.bumpVersion()
    if (puzzle.onBeamUpdate(beamResult)) {
      applyWinEffects()
    }
  }

  const resetPuzzle = (): void => {
    if (!level || !controller) return
    puzzle.reset()
    clearWinEffects()
    controller.reset() // restores yaws + clears selection + re-sims
  }

  if (level) {
    controller = new MirrorController(scene, level.mirrors, resimulateBeam)
    hud = new Hud(overlay, { onReset: resetPuzzle })
    resimulateBeam()
  }

  // --- Input -------------------------------------------------------------------
  // Drag disambiguation (F09): pointer-down on the SELECTED mirror =
  // rotate-drag; anywhere else = orbit. Sub-slop release = click (select).
  let dragMode: 'orbit' | 'rotate' = 'orbit'

  const pickAt = (cssX: number, cssY: number): number | null => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    return pickEntity(scene, camera.basis(w / h), cssX, cssY, w, h)
  }

  const input = new InputManager(canvas, {
    onDragStart: (e) => {
      hud?.dismissStart()
      dragMode = 'orbit'
      if (controller && controller.selectedId !== null && !puzzle.locked) {
        const rect = canvas.getBoundingClientRect()
        const picked = pickAt(e.clientX - rect.left, e.clientY - rect.top)
        if (picked === controller.selectedId) dragMode = 'rotate'
      }
    },
    onDrag: (dx, dy) => {
      if (dragMode === 'rotate') {
        // A rotate-drag NEVER becomes an orbit mid-gesture — if the win
        // locks input (or R resets) while dragging, the rest of the drag is
        // inert rather than lurching the camera (F09 review finding).
        if (controller && !puzzle.locked) {
          // Full drag across the canvas ≈ 180°.
          controller.rotateBy(dx * (Math.PI / Math.max(1, canvas.clientWidth)))
        }
      } else {
        camera.orbit(-dx * ORBIT_SENSITIVITY, dy * ORBIT_SENSITIVITY)
      }
    },
    onWheel: (delta) => {
      hud?.dismissStart()
      camera.zoom(Math.exp(delta * WHEEL_ZOOM_RATE))
    },
    onClick: (x, y) => {
      if (!controller) return
      controller.select(pickAt(x, y)) // null/non-mirror deselects
      hud?.setHint(
        controller.selectedId !== null
          ? 'drag horizontally or press Q / E to rotate'
          : 'click a mirror to select it',
      )
    },
  })
  input.attach()

  const onKeyDown = (e: KeyboardEvent): void => {
    hud?.dismissStart()
    if (!controller) return
    if (e.key === 'r' || e.key === 'R') {
      resetPuzzle()
      return
    }
    if (puzzle.locked) return
    if (e.key === 'q' || e.key === 'Q') controller.rotateBy(KEY_ROTATE_STEP)
    if (e.key === 'e' || e.key === 'E') controller.rotateBy(-KEY_ROTATE_STEP)
  }
  window.addEventListener('keydown', onKeyDown)

  // --- Hook (REQUIREMENTS §5.7) -------------------------------------------------
  hook.setRenderMode = (n: number) => {
    renderer.renderMode = n
  }
  hook.setRenderScale = (s: number) => {
    renderer.renderScale = s
  }
  hook.setAccumulationEnabled = (enabled: boolean) => {
    renderer.accumulator.enabled = enabled
  }
  hook.runParityCheck = () => parity.run()
  hook.setMirrorAngle = (id: number, radians: number) => {
    controller?.setYaw(id, radians)
  }
  hook.resetPuzzle = () => {
    resetPuzzle()
  }
  hook.readPixels = (x, y, pw, ph) => renderer.readPixels(x, y, pw, ph)
  hook.dump = (): MirrorForgeDump => ({
    camera: {
      azimuth: camera.azimuth,
      elevation: camera.elevation,
      dist: camera.distance,
    },
    primCount: renderer.sceneBuffer.primCount,
    materialCount: renderer.sceneBuffer.materialCount,
    beam: beamResult
      ? {
          segments: beamResult.segments.map(([a, b]) => [
            [a.x, a.y, a.z] as [number, number, number],
            [b.x, b.y, b.z] as [number, number, number],
          ]),
          hitReceiver: beamResult.hitReceiver,
        }
      : { segments: [], hitReceiver: false },
    puzzleState: level ? puzzle.state : 'none',
    selectedEntityId: controller?.selectedId ?? -1,
    renderScale: renderer.renderScale,
    bounces: renderer.currentBounces,
    resolution: renderer.resolution,
  })

  // Engineer's overlay (F10) — toggled with backtick.
  const debugOverlay = new DebugOverlay(overlay, hook, {
    setPreset: (name: PresetName) => renderer.applyPreset(name),
    getPreset: () => renderer.preset,
  })

  disposeBoot = () => {
    window.removeEventListener('keydown', onKeyDown)
    input.dispose()
    hud?.dispose()
    debugOverlay.dispose()
    renderer.dispose()
    gpu.device.destroy()
  }

  const timer = new FrameTimer()

  const frame = (now: number): void => {
    rafId = requestAnimationFrame(frame)

    const { fps, frameMs } = timer.tick(now)
    hook.fps = fps
    hook.frameMs = frameMs

    renderer.frame(now / 1000)
    hook.accumFrames = renderer.accumulator.accumFrames

    hook.frameCount++
    hook.ready = true
  }

  rafId = requestAnimationFrame(frame)
}

void boot()

// Vite HMR safety (F01 R10): re-executing this module must not spawn a second
// RAF loop. Cancel the old loop and release GPU/DOM resources before the new
// module instance boots (device.destroy() triggers device.lost with reason
// 'destroyed', which the funnel correctly treats as orderly teardown).
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    cancelAnimationFrame(rafId)
    disposeBoot?.()
  })
}

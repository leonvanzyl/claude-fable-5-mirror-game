/**
 * Pointer + wheel input with pointer capture (drag continues outside the
 * canvas). Pluggable handler interface so Feature 09 can add click-pick and
 * mirror-drag without rework (Feature 05 R2).
 */

/**
 * Lifecycle contract (for F09's pick/rotate wiring):
 *  - onDragStart and onDragEnd ALWAYS bracket every primary-button press,
 *    even a motionless click.
 *  - onClick fires additionally, after onDragEnd, when total movement stayed
 *    under the slop threshold.
 *  - A pointercancel (browser-aborted gesture) ends the drag WITHOUT
 *    onClick — a cancel is never a click.
 */
export interface InputHandlers {
  /** Pixel deltas while the primary button drags. */
  onDrag?: (dx: number, dy: number, event: PointerEvent) => void
  /** Normalized wheel delta (positive = zoom out), in ~pixel units. */
  onWheel?: (delta: number, event: WheelEvent) => void
  /** Pointer went down and up with < CLICK_SLOP px of total movement. */
  onClick?: (x: number, y: number, event: PointerEvent) => void
  onDragStart?: (event: PointerEvent) => void
  onDragEnd?: (event: PointerEvent) => void
}

const CLICK_SLOP_PX = 4

/** Wheel deltas differ across OS/browser modes — normalize to pixels. */
function normalizeWheelDelta(e: WheelEvent): number {
  switch (e.deltaMode) {
    case WheelEvent.DOM_DELTA_LINE:
      return e.deltaY * 16
    case WheelEvent.DOM_DELTA_PAGE:
      return e.deltaY * 100
    default:
      return e.deltaY
  }
}

export class InputManager {
  private dragging = false
  private pointerId: number | null = null
  private lastX = 0
  private lastY = 0
  private totalMove = 0
  private readonly disposers: (() => void)[] = []

  constructor(
    private readonly element: HTMLElement,
    private readonly handlers: InputHandlers,
  ) {}

  attach(): void {
    const el = this.element

    const onPointerDown = (e: PointerEvent): void => {
      if (e.button !== 0) return
      this.dragging = true
      this.pointerId = e.pointerId
      this.lastX = e.clientX
      this.lastY = e.clientY
      this.totalMove = 0
      el.setPointerCapture(e.pointerId)
      this.handlers.onDragStart?.(e)
    }

    const onPointerMove = (e: PointerEvent): void => {
      if (!this.dragging || e.pointerId !== this.pointerId) return
      const dx = e.clientX - this.lastX
      const dy = e.clientY - this.lastY
      this.lastX = e.clientX
      this.lastY = e.clientY
      this.totalMove += Math.abs(dx) + Math.abs(dy)
      this.handlers.onDrag?.(dx, dy, e)
    }

    const endDrag = (e: PointerEvent, mayClick: boolean): void => {
      if (!this.dragging || e.pointerId !== this.pointerId) return
      this.dragging = false
      this.pointerId = null
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      this.handlers.onDragEnd?.(e)
      if (mayClick && this.totalMove < CLICK_SLOP_PX) {
        const rect = el.getBoundingClientRect()
        this.handlers.onClick?.(e.clientX - rect.left, e.clientY - rect.top, e)
      }
    }

    const onPointerUp = (e: PointerEvent): void => endDrag(e, true)
    // A browser-aborted gesture is never a click (F05 review finding).
    const onPointerCancel = (e: PointerEvent): void => endDrag(e, false)

    const onWheel = (e: WheelEvent): void => {
      e.preventDefault() // keep page zoom/scroll out of the diorama
      this.handlers.onWheel?.(normalizeWheelDelta(e), e)
    }

    const onContextMenu = (e: Event): void => e.preventDefault()

    el.addEventListener('pointerdown', onPointerDown)
    el.addEventListener('pointermove', onPointerMove)
    el.addEventListener('pointerup', onPointerUp)
    el.addEventListener('pointercancel', onPointerCancel)
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('contextmenu', onContextMenu)

    this.disposers.push(() => {
      el.removeEventListener('pointerdown', onPointerDown)
      el.removeEventListener('pointermove', onPointerMove)
      el.removeEventListener('pointerup', onPointerUp)
      el.removeEventListener('pointercancel', onPointerCancel)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('contextmenu', onContextMenu)
    })
  }

  dispose(): void {
    for (const d of this.disposers) d()
    this.disposers.length = 0
  }
}

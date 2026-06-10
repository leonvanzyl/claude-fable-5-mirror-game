/**
 * Engineer's overlay (Feature 10 R1) — DOM, toggled with backtick. Reads
 * EXCLUSIVELY from window.__mirrorforge (one truth source; the overlay is
 * display-only and never a second state store). Perf numbers are the hook's
 * JS rolling averages — no timestamp-query dependence.
 */
import type { MirrorForgeHook } from '../debug/hook'

export interface OverlayCallbacks {
  setPreset: (name: 'low' | 'medium' | 'high') => void
  getPreset: () => string
}

const MODES = ['beauty', 'normals', 'prim id', 'hit t', 'albedo', 'direct'] as const

export class DebugOverlay {
  private root: HTMLElement
  private statsEl: HTMLElement
  private visible = false
  private intervalId: number | null = null
  private readonly onKeyDown: (e: KeyboardEvent) => void

  constructor(
    overlay: HTMLElement,
    private readonly hook: MirrorForgeHook,
    private readonly callbacks: OverlayCallbacks,
  ) {
    this.root = document.createElement('div')
    this.root.id = 'debug-overlay'
    this.root.style.cssText =
      'position:absolute;left:12px;top:12px;display:none;flex-direction:column;gap:8px;' +
      'background:rgba(8,12,20,.85);border:1px solid rgba(120,160,210,.3);border-radius:10px;' +
      'padding:12px 14px;color:#cfe0f5;font:12px ui-monospace,Consolas,monospace;' +
      'pointer-events:auto;min-width:240px;z-index:10'

    this.statsEl = document.createElement('pre')
    this.statsEl.id = 'debug-stats'
    this.statsEl.style.cssText = 'margin:0;white-space:pre;line-height:1.55'

    const modeRow = document.createElement('div')
    modeRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px'
    MODES.forEach((label, i) => {
      const b = document.createElement('button')
      b.id = `debug-mode-${i}`
      b.textContent = `${i} ${label}`
      b.style.cssText =
        'cursor:pointer;background:rgba(40,60,90,.6);color:#cfe0f5;border:1px solid ' +
        'rgba(120,160,210,.35);border-radius:5px;padding:3px 7px;font:11px ui-monospace,monospace'
      b.addEventListener('click', () => this.hook.setRenderMode?.(i))
      modeRow.appendChild(b)
    })

    const presetRow = document.createElement('div')
    presetRow.style.cssText = 'display:flex;gap:4px'
    for (const name of ['low', 'medium', 'high'] as const) {
      const b = document.createElement('button')
      b.id = `debug-preset-${name}`
      b.textContent = name
      b.style.cssText =
        'cursor:pointer;background:rgba(40,90,60,.5);color:#d4f5dc;border:1px solid ' +
        'rgba(130,210,150,.35);border-radius:5px;padding:3px 10px;font:11px ui-monospace,monospace'
      b.addEventListener('click', () => this.callbacks.setPreset(name))
      presetRow.appendChild(b)
    }

    this.root.append(this.statsEl, modeRow, presetRow)
    overlay.appendChild(this.root)

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key === '`') this.toggle()
    }
    window.addEventListener('keydown', this.onKeyDown)
  }

  toggle(): void {
    this.visible = !this.visible
    this.root.style.display = this.visible ? 'flex' : 'none'
    if (this.visible && this.intervalId === null) {
      this.intervalId = window.setInterval(() => this.refresh(), 250)
      this.refresh()
    } else if (!this.visible && this.intervalId !== null) {
      window.clearInterval(this.intervalId)
      this.intervalId = null
    }
  }

  private refresh(): void {
    const d = this.hook.dump?.()
    if (!d) return
    this.statsEl.textContent = [
      `fps         ${this.hook.fps.toFixed(1)}`,
      `frameMs     ${this.hook.frameMs.toFixed(2)}`,
      `accumFrames ${this.hook.accumFrames}`,
      `primCount   ${d.primCount}`,
      `bounces     ${d.bounces}`,
      `renderScale ${d.renderScale}`,
      `resolution  ${d.resolution[0]}×${d.resolution[1]}`,
      `puzzle      ${d.puzzleState}`,
      `preset      ${this.callbacks.getPreset()}`,
    ].join('\n')
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown)
    if (this.intervalId !== null) window.clearInterval(this.intervalId)
    this.root.remove()
  }
}

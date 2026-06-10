/**
 * DOM HUD (Feature 09 R5) — never GPU-rendered: start overlay with controls
 * (dismissed on first interaction), a minimal hint line, the win banner, and
 * a reset button.
 */

export interface HudCallbacks {
  onReset: () => void
}

export class Hud {
  private root: HTMLElement
  private startOverlay: HTMLElement
  private winBanner: HTMLElement
  private hintLine: HTMLElement

  constructor(overlay: HTMLElement, callbacks: HudCallbacks) {
    this.root = overlay

    const css = (el: HTMLElement, style: string): void => {
      el.style.cssText = style
    }

    // Start overlay.
    this.startOverlay = document.createElement('div')
    this.startOverlay.id = 'hud-start'
    css(
      this.startOverlay,
      'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;' +
        'justify-content:center;gap:14px;background:rgba(5,8,14,0.55);color:#edf2fa;' +
        'font-family:system-ui,Segoe UI,sans-serif;pointer-events:none;transition:opacity .5s',
    )
    const title = document.createElement('div')
    title.textContent = 'MIRRORFORGE'
    css(title, 'font-size:44px;font-weight:700;letter-spacing:10px;text-shadow:0 0 24px rgba(120,190,255,.6)')
    const hints = document.createElement('div')
    hints.innerHTML =
      'drag — orbit &nbsp;·&nbsp; wheel — zoom &nbsp;·&nbsp; click mirror — select<br>' +
      'drag / Q,E — rotate mirror &nbsp;·&nbsp; R — reset'
    css(hints, 'font-size:15px;line-height:1.9;color:#aebdd4;text-align:center')
    const prompt = document.createElement('div')
    prompt.textContent = 'guide the beam to the receiver'
    css(prompt, 'font-size:13px;color:#7f8da3;letter-spacing:2px;text-transform:uppercase')
    this.startOverlay.append(title, hints, prompt)

    // Hint line (in-game).
    this.hintLine = document.createElement('div')
    this.hintLine.id = 'hud-hint'
    this.hintLine.textContent = 'click a mirror to select it'
    css(
      this.hintLine,
      'position:absolute;left:50%;bottom:18px;transform:translateX(-50%);color:#9fb2cc;' +
        'font:13px system-ui,Segoe UI,sans-serif;letter-spacing:1px;opacity:0;transition:opacity .4s;' +
        'pointer-events:none;text-shadow:0 1px 4px rgba(0,0,0,.8)',
    )

    // Win banner.
    this.winBanner = document.createElement('div')
    this.winBanner.id = 'hud-win'
    css(
      this.winBanner,
      'position:absolute;left:50%;top:16%;transform:translateX(-50%);display:none;' +
        'flex-direction:column;align-items:center;gap:12px;pointer-events:none',
    )
    const wonText = document.createElement('div')
    wonText.textContent = 'SOLVED ✦'
    css(
      wonText,
      'font:700 40px system-ui,Segoe UI,sans-serif;color:#b8ffd2;letter-spacing:8px;' +
        'text-shadow:0 0 30px rgba(90,255,160,.8)',
    )
    this.winBanner.append(wonText)

    // Reset button (always available).
    const resetBtn = document.createElement('button')
    resetBtn.id = 'hud-reset'
    resetBtn.textContent = '↺ reset (R)'
    css(
      resetBtn,
      'position:absolute;right:16px;bottom:14px;pointer-events:auto;cursor:pointer;' +
        'background:rgba(20,28,42,.75);color:#cdd9ec;border:1px solid rgba(140,170,210,.35);' +
        'border-radius:8px;padding:8px 14px;font:13px system-ui,Segoe UI,sans-serif',
    )
    resetBtn.addEventListener('click', callbacks.onReset)

    overlay.append(this.startOverlay, this.hintLine, this.winBanner, resetBtn)
  }

  /** Hide the start overlay (first interaction). */
  dismissStart(): void {
    if (this.startOverlay.style.opacity === '0') return
    this.startOverlay.style.opacity = '0'
    this.hintLine.style.opacity = '1'
    window.setTimeout(() => {
      this.startOverlay.style.display = 'none'
    }, 550)
  }

  showWin(): void {
    this.winBanner.style.display = 'flex'
    this.hintLine.style.opacity = '0'
  }

  hideWin(): void {
    this.winBanner.style.display = 'none'
    this.hintLine.style.opacity = '1'
  }

  setHint(text: string): void {
    this.hintLine.textContent = text
  }

  dispose(): void {
    this.root.replaceChildren()
  }
}

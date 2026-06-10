/**
 * Polished full-screen panel shown when WebGPU boot fails, including the
 * concrete reason (Feature 01 R3). Failures must be diagnosable from a test,
 * never a silent blank canvas.
 */
export function showUnsupportedScreen(reason: string): void {
  const overlay = document.getElementById('overlay')
  if (!overlay) return

  const panel = document.createElement('div')
  panel.id = 'unsupported-screen'
  panel.style.cssText = [
    'position: absolute',
    'inset: 0',
    'display: flex',
    'flex-direction: column',
    'align-items: center',
    'justify-content: center',
    'gap: 16px',
    'background: radial-gradient(ellipse at center, #1a2030 0%, #0a0c12 100%)',
    'color: #e8ecf4',
    'font-family: system-ui, -apple-system, "Segoe UI", sans-serif',
    'text-align: center',
    'padding: 32px',
    'pointer-events: auto',
  ].join(';')

  const title = document.createElement('h1')
  title.textContent = 'MirrorForge needs WebGPU'
  title.style.cssText = 'margin: 0; font-size: 28px; font-weight: 600; letter-spacing: 0.5px'

  const reasonEl = document.createElement('p')
  reasonEl.id = 'unsupported-reason'
  reasonEl.textContent = reason
  reasonEl.style.cssText = [
    'margin: 0',
    'max-width: 640px',
    'font-size: 15px',
    'line-height: 1.5',
    'color: #ffb4a8',
    'background: rgba(255, 90, 70, 0.08)',
    'border: 1px solid rgba(255, 90, 70, 0.35)',
    'border-radius: 8px',
    'padding: 12px 18px',
    'font-family: ui-monospace, Consolas, monospace',
  ].join(';')

  const hint = document.createElement('p')
  hint.textContent =
    'Try the latest Chrome or Edge on a machine with a supported GPU. ' +
    'WebGPU may also be disabled by browser flags or enterprise policy.'
  hint.style.cssText = 'margin: 0; max-width: 560px; font-size: 14px; color: #9aa3b5; line-height: 1.5'

  panel.append(title, reasonEl, hint)
  overlay.appendChild(panel)
}

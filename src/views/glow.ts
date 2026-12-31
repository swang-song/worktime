/**
 * Edge glow: while a shift is open, the whole rim of the screen glows softly,
 * so "I am clocked in" is obvious from any screen instead of from one button.
 * (Like the light around an iPhone's display while Siri listens, kept subtle.)
 *
 * How it stays cheap on a phone:
 *  - one fixed overlay that ignores all input and takes no part in layout;
 *  - the soft rim is a static CSS mask (style.css), painted once;
 *  - the moving colour is a tiny bitmap that the GPU stretches and rotates, so
 *    a frame of the animation needs no layout, style or paint work at all.
 *
 * Purely decorative. It reads the store and never writes to it.
 */
import { store } from '../core/store'
import { el } from './dom'

/** Colours going round the rim: a full rainbow. The last one blends back into the first. */
const WHEEL_COLORS = ['#ff2d55', '#ff9500', '#ffd60a', '#32d74b', '#00c7ff', '#4b6bff', '#bf5af2']

const hexToRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/**
 * A small colour wheel as a PNG data URL, or null where canvas is unavailable.
 * Small on purpose: it is only ever seen through the soft rim, blown up about
 * ten times, and an <img> this size costs next to nothing to keep rotating —
 * a CSS gradient of the same on-screen size would need a texture far larger
 * than the screen itself.
 */
function colourWheel(): string | null {
  try {
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    const colors = WHEEL_COLORS.map(hexToRgb)
    const slices = 360
    for (let i = 0; i < slices; i++) {
      // Blend from one colour to the next, easing in and out so no hard band shows.
      const pos = (i / slices) * colors.length
      const from = colors[Math.floor(pos) % colors.length]
      const to = colors[(Math.floor(pos) + 1) % colors.length]
      const t = pos - Math.floor(pos)
      const ease = t * t * (3 - 2 * t)
      const [r, g, b] = from.map((c, k) => Math.round(c + (to[k] - c) * ease))
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`
      ctx.beginPath()
      ctx.moveTo(size / 2, size / 2)
      // Each slice runs half a step into the next one so no seams show between them.
      ctx.arc(size / 2, size / 2, size, (i / slices) * 2 * Math.PI, ((i + 1.5) / slices) * 2 * Math.PI)
      ctx.closePath()
      ctx.fill()
    }
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}

/**
 * Add the glow to the page (once, at startup). Returns a function that brings
 * it in line with the store; it is safe to call at any time and as often as
 * you like. The glow already follows every saved change and every return to
 * the tab by itself.
 */
export function mountWorkGlow(): () => void {
  const ring = el('div', { class: 'work-glow-ring' })
  const wheel = colourWheel()
  if (wheel) ring.append(el('img', { class: 'work-glow-spin', src: wheel, alt: '', draggable: 'false' }))
  else ring.classList.add('flat') // no moving colour: a still gradient from the stylesheet instead

  const glow = el('div', { class: 'work-glow', 'aria-hidden': 'true' }, ring)
  document.body.append(glow)

  // The one rule: lit exactly while a shift is open, unless it is turned off in
  // the settings. The fade is a CSS transition.
  const sync = () => {
    glow.classList.toggle('on', store.glowEnabled() && store.getOpenShift() !== null)
  }

  sync()
  store.subscribe(sync) // the setting, clocking in or out, editing or deleting the open shift, importing a backup
  document.addEventListener('visibilitychange', sync) // coming back to the tab / reopening the installed app
  window.addEventListener('pageshow', sync) // restored from the back/forward cache
  return sync
}

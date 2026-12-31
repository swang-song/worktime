import './style.css'
import { renderHome } from './views/home'
import { renderCycleDetail } from './views/cycleDetail'
import { renderSettings } from './views/settings'
import { renderCycleSettings } from './views/cycleSettings'
import { mountWorkGlow } from './views/glow'

const app = document.getElementById('app')!
let cleanup: (() => void) | null = null
/** Brings the "working" edge glow in line with the store. A no-op until (and unless) the glow is mounted. */
let syncGlow: () => void = () => {}

function route() {
  cleanup?.()
  cleanup = null
  app.replaceChildren()

  const hash = location.hash || '#/'
  if (hash.startsWith('#/cycle/')) {
    const day = Number(hash.slice('#/cycle/'.length))
    cleanup = renderCycleDetail(app, Number.isFinite(day) ? day : 0)
  } else if (hash === '#/settings/cycle') {
    cleanup = renderCycleSettings(app)
  } else if (hash === '#/settings') {
    cleanup = renderSettings(app)
  } else {
    cleanup = renderHome(app)
  }
  window.scrollTo(0, 0)
  syncGlow()
}

window.addEventListener('hashchange', route)
route()

// The glow lives outside #app, so it stays put across route changes. It is
// decoration: mounted after the first screen is up, and if anything about it
// fails the app carries on without it.
try {
  syncGlow = mountWorkGlow()
} catch (e) {
  console.error(e)
}

// Ask the browser to persist our data. Matters most on iOS Safari, which can
// evict script-writable storage after 7 days of no use for non-installed PWAs.
// A home-screen-installed PWA plus this request keeps clock-in data safe.
navigator.storage?.persist?.()

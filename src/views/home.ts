/** Home screen — replicates MainActivity: live today/cycle totals + clock toggle. */
import { store } from '../core/store'
import { cycleContaining, cycleRangeLabel, previousCycle } from '../core/cycle'
import { todayEpochDay } from '../core/dates'
import { el, go, money } from './dom'

export function renderHome(root: HTMLElement): () => void {
  let lockUntil = 0

  const todayAmount = el('div', { class: 'today-amount' })
  const todayHours = el('div', { class: 'today-hours' })

  const thisRange = el('div', { class: 'cycle-range' })
  const thisAmount = el('div', { class: 'cycle-amount link' })
  const lastRange = el('div', { class: 'cycle-range' })
  const lastAmount = el('div', { class: 'cycle-amount link' })

  const toggleBtn = el('button', { class: 'toggle-btn' })
  const lockLabel = el('div', { class: 'lock-label' })

  // Full-width row card matching the Android layout: label + range on the
  // left, amount on the right.
  const cycleCard = (label: string, range: HTMLElement, amount: HTMLElement, onClick: () => void) =>
    el(
      'div',
      { class: 'cycle-card', onclick: onClick },
      el('div', { class: 'cycle-left' }, el('div', { class: 'cycle-label', text: label }), range),
      amount,
    )

  root.append(
    el(
      'div',
      { class: 'screen' },
      el(
        'header',
        { class: 'app-header' },
        el('div', { class: 'app-title', text: 'Work Time' }),
        el('button', { class: 'icon-btn', title: 'Settings', onclick: () => go('#/settings') }, gear()),
      ),
      el(
        'section',
        { class: 'today-block' },
        el('div', { class: 'today-label', text: 'Today' }),
        todayAmount,
        todayHours,
      ),
      el(
        'section',
        { class: 'cycles' },
        cycleCard('This cycle', thisRange, thisAmount, () => go(`#/cycle/${currentCycles().thisCycle.start}`)),
        cycleCard('Last cycle', lastRange, lastAmount, () => go(`#/cycle/${currentCycles().lastCycle.start}`)),
      ),
      el('div', { class: 'spacer' }),
      el('section', { class: 'toggle-block' }, lockLabel, toggleBtn),
    ),
  )

  toggleBtn.addEventListener('click', onToggle)

  /** The cycle today falls in and the one right before it, under the pay cycle set in Settings. */
  function currentCycles() {
    const config = store.cycleConfig()
    const thisCycle = cycleContaining(todayEpochDay(), config)
    return { thisCycle, lastCycle: previousCycle(thisCycle, config) }
  }

  function onToggle() {
    const now = Date.now()
    if (now < lockUntil) return
    const open = store.getOpenShift()
    if (open) store.endShift(open.id, now)
    else store.startShift(now)
    lockUntil = now + 5000
    refresh()
  }

  function refresh() {
    const now = Date.now()
    const today = todayEpochDay()

    const t = store.totalsBetween(today, today + 1, now)
    todayAmount.textContent = money(t.earnings)
    todayHours.textContent = `${t.hours.toFixed(2)} h worked today`

    const { thisCycle, lastCycle } = currentCycles()
    thisRange.textContent = cycleRangeLabel(thisCycle)
    thisAmount.textContent = money(store.totalsBetween(thisCycle.start, thisCycle.end, now).earnings)
    lastRange.textContent = cycleRangeLabel(lastCycle)
    lastAmount.textContent = money(store.totalsBetween(lastCycle.start, lastCycle.end, now).earnings)

    const working = store.getOpenShift() !== null
    toggleBtn.textContent = working ? 'Working' : 'Resting'
    toggleBtn.classList.toggle('working', working)
    toggleBtn.classList.toggle('resting', !working)

    const remaining = lockUntil - now
    if (remaining > 0) {
      lockLabel.textContent = `Locked · ${Math.ceil(remaining / 1000)}s`
      lockLabel.style.visibility = 'visible'
    } else {
      lockLabel.style.visibility = 'hidden'
    }
  }

  refresh()
  const ticker = window.setInterval(refresh, 1000)
  return () => window.clearInterval(ticker)
}

function gear(): SVGElement {
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', '24')
  svg.setAttribute('height', '24')
  const path = document.createElementNS(NS, 'path')
  path.setAttribute('fill', 'currentColor')
  path.setAttribute(
    'd',
    'M12 15.5A3.5 3.5 0 0 1 8.5 12 3.5 3.5 0 0 1 12 8.5a3.5 3.5 0 0 1 3.5 3.5 3.5 3.5 0 0 1-3.5 3.5zm7.43-2.53c.04-.32.07-.64.07-.97 0-.33-.03-.66-.07-1l2.11-1.63c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.31-.61-.22l-2.49 1c-.52-.4-1.08-.73-1.69-.98l-.38-2.65A.488.488 0 0 0 14 2h-4c-.25 0-.46.18-.49.42l-.38 2.65c-.61.25-1.17.59-1.69.98l-2.49-1c-.23-.09-.49 0-.61.22l-2 3.46c-.13.22-.07.49.12.64L2.57 11c-.04.34-.07.67-.07 1 0 .33.03.65.07.97l-2.11 1.66c-.19.15-.24.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1.01c.52.4 1.08.74 1.69.99l.38 2.65c.03.24.24.42.49.42h4c.25 0 .46-.18.49-.42l.38-2.65c.61-.25 1.17-.59 1.69-.99l2.49 1.01c.23.08.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64l-2.11-1.66z',
  )
  svg.append(path)
  return svg
}

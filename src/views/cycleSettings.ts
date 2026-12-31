/**
 * Pay-cycle page: how long a cycle is, the day it starts, and a calendar with
 * the days of that cycle lit up. Settings shows a single "Pay cycle" row that
 * opens this, so the main Settings screen stays short.
 *
 * The calendar can be tapped as well: a day becomes the start date, and with
 * Custom the first tap is the first day and the second tap the last day.
 *
 * Nothing here touches recorded shifts: the cycle is only how they are grouped
 * into "This cycle" / "Last cycle". Nothing is stored until Save is tapped, and
 * only a setting that passes parseCycleConfig() can be saved.
 */
import { store } from '../core/store'
import { GRID_DAYS, isWhole, monthIndex, monthPage, monthsLabel, pageFor } from '../core/calendar'
import {
  MAX_ANCHOR_EPOCH_DAY,
  MAX_CUSTOM_DAYS,
  MAX_MONTH_START_DAY,
  MIN_ANCHOR_EPOCH_DAY,
  cycleContaining,
  ordinal,
  parseCycleConfig,
  type Cycle,
  type CycleConfig,
} from '../core/cycle'
import { epochDayToYmd, formatMonthDay, formatMonthDayYear, fromDateInput, toDateInput, todayEpochDay, ymdToEpochDay } from '../core/dates'
import { backArrow, chevronRight, el, field, go } from './dom'
import { toast } from './modal'

type Choice = 'w1' | 'w2' | 'w3' | 'w4' | 'month' | 'custom'

const PRESETS: { id: Choice; label: string }[] = [
  { id: 'w1', label: '1 week' },
  { id: 'w2', label: '2 weeks' },
  { id: 'w3', label: '3 weeks' },
  { id: 'w4', label: '4 weeks' },
  { id: 'month', label: '1 month' },
]

const dayOfMonth = (epochDay: number) => epochDayToYmd(epochDay).day

/** Monthly cycles start on the 28th at the latest, so that February has the day too. */
function monthlyStart(epochDay: number): number {
  const { year, month, day } = epochDayToYmd(epochDay)
  return ymdToEpochDay(year, month, Math.min(day, MAX_MONTH_START_DAY))
}

export function renderCycleSettings(root: HTMLElement): () => void {
  const today = todayEpochDay()
  const saved = store.cycleConfig()
  const now = cycleContaining(today, saved)

  // --- what the page currently describes ---
  let choice: Choice = saved.kind === 'weeks' ? (`w${saved.weeks}` as Choice) : saved.kind
  /** First day of the cycle shown; null while the date field is empty or half typed. */
  let start: number | null = now.start
  /** Last day, used by Custom only; null between the first and the second tap. */
  let end: number | null = now.end - 1
  /** First day on the calendar, and its title. */
  let page = pageFor(now)
  let title = monthsLabel(now.start, now.end - 1)

  // --- length ---
  const chip = (id: Choice, label: string) => {
    const input = el('input', { type: 'radio', name: 'cycle-length', value: id })
    input.checked = id === choice
    input.addEventListener('change', () => choose(id))
    return el('label', { class: 'chip' }, input, el('span', { text: label }))
  }
  const strip = el('div', { class: 'chip-strip' }, ...PRESETS.map((p) => chip(p.id, p.label)))
  // One box with an arrow at each end, so that it reads as a single thing that slides.
  const arrow = (step: 1 | -1) =>
    el(
      'button',
      {
        class: `slide ${step === 1 ? 'slide-on' : 'slide-back'}`,
        type: 'button',
        tabindex: '-1',
        'aria-hidden': 'true',
        onclick: () => strip.scrollBy({ left: step * strip.clientWidth * 0.7, behavior: 'smooth' }),
      },
      chevronRight(),
    )
  const chips = el(
    'div',
    { class: 'chips', role: 'radiogroup', 'aria-label': 'Cycle length' },
    el('div', { class: 'slider' }, arrow(-1), strip, arrow(1)),
    chip('custom', 'Custom'),
  )

  // --- dates ---
  const dateInput = () =>
    el('input', {
      class: 'text-input',
      type: 'date',
      min: toDateInput(MIN_ANCHOR_EPOCH_DAY),
      max: toDateInput(MAX_ANCHOR_EPOCH_DAY),
    })
  const startInput = dateInput()
  const endInput = dateInput()
  const daySelect = el('select', { class: 'text-input' })
  for (let day = 1; day <= MAX_MONTH_START_DAY; day++) {
    daySelect.append(el('option', { value: String(day), text: `${ordinal(day)} of the month` }))
  }
  const startField = field('Start date', startInput)
  const endField = field('End date', endInput)
  const dayField = field('Start date', daySelect)

  // --- calendar ---
  const calendarTitle = el('div', { class: 'cal-title' })
  const days = Array.from({ length: GRID_DAYS }, (_, i) =>
    // The fields above do the same from the keyboard, so 42 more tab stops would only be in the way.
    el('button', { class: 'cal-day', type: 'button', tabindex: '-1', onclick: () => pick(page + i) }),
  )
  const spoken = el('div', { class: 'sr-only', 'aria-live': 'polite' })
  const calendar = el(
    'div',
    { class: 'calendar' },
    el(
      'div',
      { class: 'cal-head' },
      calendarTitle,
      el('button', { class: 'icon-btn cal-prev', type: 'button', title: 'Earlier', onclick: () => turn(-1) }, chevronRight()),
      el('button', { class: 'icon-btn', type: 'button', title: 'Later', onclick: () => turn(1) }, chevronRight()),
    ),
    el('div', { class: 'cal-week', 'aria-hidden': 'true' }, ...['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => el('span', { text: d }))),
    el('div', { class: 'cal-grid' }, ...days),
    spoken,
  )

  root.append(
    el(
      'div',
      { class: 'screen' },
      el(
        'header',
        { class: 'app-header' },
        el('button', { class: 'icon-btn', title: 'Back', onclick: () => go('#/settings') }, backArrow()),
        el('div', { class: 'app-title', text: 'Pay cycle' }),
      ),
      el(
        'section',
        { class: 'form padded' },
        el('div', { class: 'field' }, el('div', { class: 'field-label', text: 'Cycle length' }), chips),
        el('div', { class: 'date-row' }, startField, dayField, endField),
        calendar,
        el('div', { class: 'hint flush', text: 'Only the grouping changes. Your records stay the same.' }),
        el('button', { class: 'primary-btn', text: 'Save', onclick: onSave }),
      ),
    ),
  )

  startInput.addEventListener('input', () => {
    start = fromDateInput(startInput.value)
    if (start !== null && end !== null && end < start) end = null
    sync('start')
  })
  endInput.addEventListener('input', () => {
    end = fromDateInput(endInput.value)
    sync('end')
  })
  daySelect.addEventListener('change', () => {
    start = cycleContaining(today, { kind: 'month', startDay: Number(daySelect.value) }).start
    sync()
  })
  const stopSliding = slideWithMouse(strip)

  /** The setting the page describes with the cycle it lights up, or why it cannot be saved. */
  function read(): { config: CycleConfig; cycle: Cycle } | { error: string } {
    if (start === null) return { error: 'Choose a start date' }
    let candidate: unknown
    if (choice === 'month') {
      candidate = { kind: 'month', startDay: dayOfMonth(monthlyStart(start)) }
    } else if (choice === 'custom') {
      if (end === null) return { error: 'Choose an end date' }
      if (end < start) return { error: 'The end date is before the start date' }
      if (end - start >= MAX_CUSTOM_DAYS) return { error: `A cycle can have up to ${MAX_CUSTOM_DAYS} days` }
      candidate = { kind: 'custom', days: end - start + 1, anchorEpochDay: start }
    } else {
      candidate = { kind: 'weeks', weeks: Number(choice.slice(1)), anchorEpochDay: start }
    }
    // The same check the store applies: what the calendar shows is what gets saved.
    const config = parseCycleConfig(candidate)
    if (!config) return { error: 'Choose a start date between 1970 and 2199' }
    return { config, cycle: cycleContaining(choice === 'month' ? monthlyStart(start) : start, config) }
  }

  function choose(next: Choice) {
    const before = read()
    // Custom begins with the days that were lit, ready to be adjusted.
    if (next === 'custom' && 'cycle' in before) {
      start = before.cycle.start
      end = before.cycle.end - 1
    }
    choice = next
    sync()
    if (choice !== 'custom') strip.scrollTo({ left: chosenLeft(), behavior: 'smooth' })
  }

  function pick(day: number) {
    if (choice !== 'custom') {
      start = day
    } else if (start === null || end !== null || day < start) {
      start = day
      end = null
    } else if (day - start >= MAX_CUSTOM_DAYS) {
      toast(`A cycle can have up to ${MAX_CUSTOM_DAYS} days`)
      return
    } else {
      end = day
    }
    sync('tap')
  }

  /** Turn the calendar to the month before or after the one the page is about. */
  function turn(step: 1 | -1) {
    // +6: the first week of a month's page may begin in the month before.
    const month = monthIndex(page + 6)
    const next = step === -1 && page !== monthPage(month) ? month : month + step
    const first = monthPage(next)
    if (first < MIN_ANCHOR_EPOCH_DAY || first + GRID_DAYS > MAX_ANCHOR_EPOCH_DAY) return
    page = first
    title = monthsLabel(page + 6, page + 6)
    paint()
  }

  /** Bring the fields and the calendar in line after a change. A field that is being typed in is left alone. */
  function sync(from?: 'start' | 'end' | 'tap') {
    startField.hidden = choice === 'month'
    dayField.hidden = choice !== 'month'
    endField.hidden = choice !== 'custom'
    if (from !== 'start') startInput.value = start === null ? '' : toDateInput(start)
    if (from !== 'end') endInput.value = end === null ? '' : toDateInput(end)
    if (start !== null) daySelect.value = String(dayOfMonth(monthlyStart(start)))
    endField.classList.toggle('next', end === null)

    const result = read()
    if ('cycle' in result) {
      const whole = isWhole(result.cycle, page)
      // Two taps can span several months; the page must not jump away from the second one.
      if (whole || choice !== 'custom' || from !== 'tap') {
        if (!whole) page = pageFor(result.cycle)
        title = monthsLabel(result.cycle.start, result.cycle.end - 1)
      }
    }
    paint()
  }

  function paint() {
    const result = read()
    const halfPicked = choice === 'custom' && start !== null && end === null
    const lit: Cycle | null = 'cycle' in result ? result.cycle : halfPicked ? { start: start!, end: start! + 1 } : null
    calendarTitle.textContent = title
    days.forEach((cell, i) => {
      const day = page + i
      const date = dayOfMonth(day)
      const inside = lit !== null && day >= lit.start && day < lit.end
      cell.className = 'cal-day'
      cell.classList.toggle('lit', inside)
      cell.classList.toggle('first', inside && day === lit.start)
      cell.classList.toggle('last', inside && day === lit.end - 1)
      cell.classList.toggle('today', day === today)
      cell.disabled = choice === 'month' && date > MAX_MONTH_START_DAY
      cell.setAttribute('aria-label', formatMonthDayYear(day))
      cell.replaceChildren(
        el('span', {}, (date === 1 || i === 0) && el('small', { text: formatMonthDay(day).slice(0, 3) }), String(date)),
      )
    })
    const text = 'error' in result ? '' : `${formatMonthDayYear(result.cycle.start)} to ${formatMonthDayYear(result.cycle.end - 1)}`
    if (spoken.textContent !== text) spoken.textContent = text
  }

  /** Where the chosen length sits in the middle of the strip, so its neighbours can be seen and tapped. */
  function chosenLeft(): number {
    const chosen = strip.querySelector<HTMLElement>('input:checked')?.parentElement
    const left = chosen ? chosen.offsetLeft - (strip.clientWidth - chosen.offsetWidth) / 2 : 0
    // Do not cut a sliver off the first length.
    return left < 30 ? 0 : left
  }

  /** Slide in once from the far side when the page opens, which shows that the row can slide. */
  function slideIn() {
    const left = chosenLeft()
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const end = strip.scrollWidth - strip.clientWidth
    if (!still) strip.scrollLeft = left > end / 2 ? 0 : end
    strip.scrollTo({ left, behavior: still ? 'instant' : 'smooth' })
  }

  function onSave() {
    const result = read()
    if ('error' in result) {
      toast(result.error)
      return
    }
    if (!store.saveCycle(result.config)) {
      toast('This cycle is not valid')
      return
    }
    toast('Saved')
    go('#/settings')
  }

  sync()
  requestAnimationFrame(slideIn)
  return stopSliding
}

/** Fingers slide the strip by themselves; this lets a mouse drag it too. Also marks the side that has more behind it. */
function slideWithMouse(strip: HTMLElement): () => void {
  let from: { x: number; left: number } | null = null
  let moved = false
  const box = strip.parentElement!
  const fade = () => {
    box.classList.toggle('more-before', strip.scrollLeft > 1)
    box.classList.toggle('more-after', strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1)
  }
  const move = (e: PointerEvent) => {
    if (!from) return
    if (Math.abs(e.clientX - from.x) > 4) moved = true
    if (moved) strip.scrollLeft = from.left - (e.clientX - from.x)
  }
  const drop = () => {
    from = null
  }
  strip.addEventListener('pointerdown', (e) => {
    moved = false
    if (e.pointerType === 'mouse') from = { x: e.clientX, left: strip.scrollLeft }
  })
  // A drag that ends on a length must not choose it.
  strip.addEventListener('click', (e) => moved && e.preventDefault(), true)
  strip.addEventListener('scroll', fade, { passive: true })
  addEventListener('pointermove', move)
  addEventListener('pointerup', drop)
  addEventListener('resize', fade)
  requestAnimationFrame(fade)
  return () => {
    removeEventListener('pointermove', move)
    removeEventListener('pointerup', drop)
    removeEventListener('resize', fade)
  }
}

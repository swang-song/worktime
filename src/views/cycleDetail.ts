/** Cycle detail — replicates CycleDetailActivity: per-day grouping, overrides, CRUD. */
import { store } from '../core/store'
import { cycleContaining, cycleRangeLabel } from '../core/cycle'
import type { Shift } from '../core/pay'
import {
  epochDayOfMillis,
  formatDayHeader,
  formatTime,
  fromDateTimeLocalInput,
  startOfDayMillis,
  toDateTimeLocalInput,
  todayEpochDay,
} from '../core/dates'
import { backArrow, el, field, go, money, multText } from './dom'
import { openModal, toast } from './modal'

export function renderCycleDetail(root: HTMLElement, routeDay: number): () => void {
  // The route names a day; show the cycle that day falls in under the pay
  // cycle set in Settings. Home always links to a cycle's first day, but a link
  // from before the setting was changed may point into the middle of one.
  const cycle = cycleContaining(routeDay, store.cycleConfig())
  const fromMs = () => startOfDayMillis(cycle.start)
  const toMs = () => startOfDayMillis(cycle.end)

  const listContainer = el('div', { class: 'list' })
  const totalText = el('div', { class: 'total-bar' })

  root.append(
    el(
      'div',
      { class: 'screen' },
      el(
        'header',
        { class: 'app-header' },
        el('button', { class: 'icon-btn', title: 'Back', onclick: () => go('#/') }, backArrow()),
        el('div', { class: 'app-title', text: cycleRangeLabel(cycle) }),
      ),
      listContainer,
      totalText,
      el('button', { class: 'fab', title: 'Add record', onclick: () => showShiftDialog(null) }, '+'),
    ),
  )

  function rebuild() {
    const now = Date.now()
    const calc = store.calculator()
    const shifts = store.shiftsStartingBetween(fromMs(), toMs())
    const overrides = store.getOverridesBetween(cycle.start, cycle.end)

    listContainer.replaceChildren()

    if (shifts.length === 0) {
      listContainer.append(el('div', { class: 'empty', text: 'No records in this cycle' }))
    }

    const byDay = new Map<number, Shift[]>()
    for (const s of shifts) {
      const day = epochDayOfMillis(s.startMillis)
      const arr = byDay.get(day) ?? []
      arr.push(s)
      byDay.set(day, arr)
    }

    for (const day of [...byDay.keys()].sort((a, b) => a - b)) {
      const dayShifts = byDay.get(day)!
      const totals = calc.totals(dayShifts, now, overrides)
      const mult = calc.multiplierForDay(day, overrides)
      const overridden = overrides.has(day)

      const multView = el('span', { class: `day-mult ${overridden ? 'overridden' : ''}`, text: `×${multText(mult)}` })
      listContainer.append(
        el(
          'div',
          { class: 'day-header', onclick: () => showMultiplierDialog(day, mult) },
          el('span', { class: 'day-name', text: formatDayHeader(day) }),
          multView,
          el('span', { class: 'day-summary', text: `${totals.hours.toFixed(2)} h   ${money(totals.earnings)}` }),
        ),
      )

      for (const shift of dayShifts) {
        listContainer.append(
          el(
            'div',
            { class: 'shift-row', onclick: () => showShiftDialog(shift) },
            el('span', { class: 'shift-times', text: shiftLabel(shift, day) }),
            el('span', { class: 'shift-hours', text: `${calc.hours(shift, now).toFixed(2)} h` }),
          ),
        )
      }
    }

    const t = calc.totals(shifts, now, overrides)
    totalText.textContent = `Total: ${t.hours.toFixed(2)} h   ${money(t.earnings)}`
  }

  function shiftLabel(shift: Shift, day: number): string {
    const startStr = formatTime(shift.startMillis)
    let endStr: string
    if (shift.endMillis === null) endStr = '(working)'
    else if (epochDayOfMillis(shift.endMillis) === day) endStr = formatTime(shift.endMillis)
    else endStr = `${formatTime(shift.endMillis)} (+1)`
    return `${startStr} → ${endStr}`
  }

  /** Tap a day header to override that day's pay multiplier (e.g. public holiday). */
  function showMultiplierDialog(day: number, currentMult: number) {
    const input = el('input', {
      class: 'text-input',
      type: 'number',
      step: '0.01',
      min: '0',
      value: multText(currentMult),
      placeholder: 'e.g. 1.5 for a public holiday',
    })
    openModal({
      title: `Pay multiplier · ${formatDayHeader(day)}`,
      content: input,
      buttons: [
        {
          text: 'Default',
          kind: 'neutral',
          onClick: () => {
            store.clearDayOverride(day)
            rebuild()
          },
        },
        { text: 'Cancel', kind: 'negative', onClick: () => {} },
        {
          text: 'Save',
          onClick: () => {
            const value = Number(input.value)
            if (!Number.isFinite(value) || value <= 0) {
              toast('Please enter a valid positive number')
              return false
            }
            store.setDayOverride(day, value)
            rebuild()
          },
        },
      ],
    })
  }

  /** New records default to 09:00 of today when today is inside this cycle, else cycle start day. */
  function defaultNewShiftStart(): number {
    const today = todayEpochDay()
    const day = today >= cycle.start && today < cycle.end ? today : cycle.start
    return startOfDayMillis(day) + 9 * 3_600_000
  }

  /** Edit an existing shift, or add a new one when [existing] is null. */
  function showShiftDialog(existing: Shift | null) {
    const defaultStart = defaultNewShiftStart()
    const startMillis = existing?.startMillis ?? defaultStart
    const initialEnd = existing?.endMillis ?? (existing === null ? defaultStart + 3_600_000 : null)

    const startInput = el('input', { class: 'text-input', type: 'datetime-local', step: '1', value: toDateTimeLocalInput(startMillis) })
    const endInput = el('input', { class: 'text-input', type: 'datetime-local', step: '1' })
    if (initialEnd !== null) endInput.value = toDateTimeLocalInput(initialEnd)

    const workingChk = el('input', { type: 'checkbox' }) as HTMLInputElement
    workingChk.checked = existing !== null && existing.endMillis === null
    const syncEnd = () => {
      endInput.disabled = workingChk.checked
    }
    workingChk.addEventListener('change', syncEnd)
    syncEnd()

    const content = el(
      'div',
      { class: 'form' },
      field('Start', startInput),
      field('End', endInput),
      el('label', { class: 'checkbox-row' }, workingChk, el('span', { text: 'Still working (no end time)' })),
    )

    const buttons = []
    if (existing !== null) {
      buttons.push({
        text: 'Delete',
        kind: 'neutral' as const,
        onClick: () => confirmDelete(existing),
      })
    }
    buttons.push({ text: 'Cancel', kind: 'negative' as const, onClick: () => {} })
    buttons.push({
      text: 'Save',
      onClick: () => {
        const start = fromDateTimeLocalInput(startInput.value)
        const end = workingChk.checked ? null : fromDateTimeLocalInput(endInput.value)
        if (existing === null && end === null) {
          toast('Please set an end time')
          return false
        }
        if (end !== null && end <= start) {
          toast('End time must be after start time')
          return false
        }
        if (existing === null) store.insertShift(start, end!)
        else store.updateShift(existing.id, start, end)
        rebuild()
      },
    })

    openModal({ title: existing === null ? 'Add record' : 'Edit record', content, buttons })
  }

  function confirmDelete(shift: Shift) {
    openModal({
      content: el('div', { class: 'modal-message', text: 'Delete this record?' }),
      buttons: [
        { text: 'Cancel', kind: 'negative', onClick: () => {} },
        {
          text: 'Delete',
          kind: 'neutral',
          onClick: () => {
            store.deleteShift(shift.id)
            rebuild()
          },
        },
      ],
    })
  }

  rebuild()
  return () => {}
}

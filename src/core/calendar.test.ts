import { describe, expect, it } from 'vitest'
import { GRID_DAYS, isWhole, mondayOf, monthIndex, monthPage, monthsLabel, pageFor } from './calendar'
import { cycleContaining, type CycleConfig } from './cycle'
import { dayOfWeek, ymdToEpochDay as d } from './dates'

describe('calendar page', () => {
  it('starts on the Monday on or before a day', () => {
    expect(mondayOf(d(2026, 12, 21))).toBe(d(2026, 12, 21)) // a Monday
    expect(mondayOf(d(2026, 12, 27))).toBe(d(2026, 12, 21)) // a Sunday
  })

  it('counts months across a new year', () => {
    expect(monthIndex(d(2027, 1, 1))).toBe(monthIndex(d(2026, 12, 31)) + 1)
    expect(monthPage(monthIndex(d(2026, 12, 9)))).toBe(d(2026, 11, 30))
    expect(monthPage(monthIndex(d(2026, 12, 9)) + 1)).toBe(d(2026, 12, 28))
  })

  it('shows the month of the cycle when the cycle fits on it', () => {
    expect(pageFor({ start: d(2026, 12, 21), end: d(2027, 1, 4) })).toBe(d(2026, 11, 30))
  })

  it('shows every preset cycle whole, whatever day it starts on', () => {
    for (let start = d(2026, 1, 1); start <= d(2028, 3, 1); start++) {
      const configs: CycleConfig[] = [1, 2, 3, 4].map((weeks) => ({ kind: 'weeks', weeks: weeks as 1, anchorEpochDay: start }))
      const day = new Date(start * 86_400_000).getUTCDate()
      if (day <= 28) configs.push({ kind: 'month', startDay: day })
      for (const config of configs) {
        const cycle = cycleContaining(start, config)
        const page = pageFor(cycle)
        expect(cycle.start).toBe(start)
        expect(dayOfWeek(page)).toBe(1)
        expect(isWhole(cycle, page)).toBe(true)
      }
    }
  })

  it('shows the start of a cycle too long to fit', () => {
    const page = pageFor({ start: d(2026, 12, 21), end: d(2027, 6, 1) })
    expect(page).toBe(d(2026, 12, 21))
    expect(page + GRID_DAYS).toBeGreaterThan(d(2026, 12, 21))
  })

  it('names the months', () => {
    expect(monthsLabel(d(2026, 12, 1), d(2026, 12, 14))).toBe('December 2026')
    expect(monthsLabel(d(2026, 11, 23), d(2026, 12, 6))).toBe('Nov – Dec 2026')
    expect(monthsLabel(d(2026, 12, 21), d(2027, 1, 3))).toBe('Dec 2026 – Jan 2027')
  })
})

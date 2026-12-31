/**
 * The small calendar on the pay-cycle page: which days it shows.
 *
 * It always shows six Monday-first weeks. That is enough to show any cycle of
 * up to 36 days whole, whatever weekday it starts on, so every preset (a month
 * included) is visible in one piece and the page never changes height.
 */
import type { Cycle } from './cycle'
import { dayOfWeek, epochDayToYmd, ymdToEpochDay } from './dates'

export const GRID_DAYS = 42

/** The Monday on or before a day. */
export function mondayOf(epochDay: number): number {
  return epochDay - ((dayOfWeek(epochDay) + 6) % 7)
}

/** Months counted from year 0, so that the next month is always +1. */
export function monthIndex(epochDay: number): number {
  const { year, month } = epochDayToYmd(epochDay)
  return year * 12 + month - 1
}

/** First day shown on the page of a month. */
export function monthPage(index: number): number {
  return mondayOf(ymdToEpochDay(Math.floor(index / 12), (index % 12) + 1, 1))
}

/** First day to show so that a cycle is seen whole: its month's page, or its own first week when that cuts it off. */
export function pageFor(cycle: Cycle): number {
  const page = monthPage(monthIndex(cycle.start))
  return isWhole(cycle, page) ? page : mondayOf(cycle.start)
}

/** Whether the page starting on [page] shows every day of the cycle. */
export function isWhole(cycle: Cycle, page: number): boolean {
  return cycle.start >= page && cycle.end <= page + GRID_DAYS
}

/** "December 2026", "Nov – Dec 2026", "Dec 2026 – Jan 2027": the months from one day to another. */
export function monthsLabel(first: number, last: number): string {
  const a = epochDayToYmd(first)
  const b = epochDayToYmd(last)
  if (a.year === b.year && a.month === b.month) return `${LONG_MONTHS[a.month - 1]} ${a.year}`
  const short = (m: number) => LONG_MONTHS[m - 1].slice(0, 3)
  return `${short(a.month)}${a.year === b.year ? '' : ` ${a.year}`} – ${short(b.month)} ${b.year}`
}

const LONG_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

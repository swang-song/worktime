/**
 * Pay cycles: how shifts are grouped for the "This cycle" / "Last cycle" totals.
 *
 * The cycle used to be fixed: two weeks, anchored at Monday 2026-06-22 (so
 * 2026-06-22..2026-07-05 is one full cycle; ported 1:1 from CycleCalendar.kt).
 * That is still DEFAULT_CYCLE, and it is what applies whenever no setting (or
 * no valid setting) is stored — so anyone who never opens the pay-cycle page
 * keeps exactly the cycles they always had.
 *
 * A cycle is only a way of grouping. Shifts are stored by timestamp and day
 * overrides by epoch day; changing the cycle never rewrites either of them.
 *
 * Epoch days in, epoch days out. Works for dates before the anchor too.
 */
import { epochDayToYmd, formatMonthDay, formatMonthDayYear, ymdToEpochDay } from './dates'

export const ANCHOR_EPOCH_DAY = ymdToEpochDay(2026, 6, 22)
/** Length of the DEFAULT cycle only. Views must not assume it — ask cycleContaining(). */
export const CYCLE_DAYS = 14

/**
 * - weeks:  1 to 4 whole weeks, repeating from `anchorEpochDay` (any day a cycle starts on).
 * - month:  calendar months; `startDay` (1..28) is the day of the month a cycle starts on.
 * - custom: any fixed length from 1 to 366 days, repeating from `anchorEpochDay`.
 */
export type CycleConfig =
  | { kind: 'weeks'; weeks: 1 | 2 | 3 | 4; anchorEpochDay: number }
  | { kind: 'month'; startDay: number }
  | { kind: 'custom'; days: number; anchorEpochDay: number }

/** The original fixed cycle. Frozen: it is handed out as-is and must never be edited in place. */
export const DEFAULT_CYCLE: CycleConfig = Object.freeze<CycleConfig>({
  kind: 'weeks',
  weeks: 2,
  anchorEpochDay: ANCHOR_EPOCH_DAY,
})

/** Capped at 28 so that every month, February included, has the start day. */
export const MAX_MONTH_START_DAY = 28
export const MAX_CUSTOM_DAYS = 366
/** Anchors outside 1970..2199 are treated as garbage rather than trusted. */
export const MIN_ANCHOR_EPOCH_DAY = ymdToEpochDay(1970, 1, 1)
export const MAX_ANCHOR_EPOCH_DAY = ymdToEpochDay(2199, 12, 31)

/** One cycle as a half-open range of epoch days: `start` is in it, `end` is the first day after it. */
export interface Cycle {
  start: number
  end: number
}

const isIntBetween = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

/**
 * Strict check of something that claims to be a cycle setting. Returns a clean
 * copy holding only the known fields, or null if anything at all is off (wrong
 * type, out of range, NaN, missing field, unknown kind).
 *
 * The input is untrusted: it comes straight out of localStorage, a backup file
 * or a form. This must never throw — it runs while the app is loading its data.
 */
export function parseCycleConfig(value: unknown): CycleConfig | null {
  try {
    if (typeof value !== 'object' || value === null) return null
    const v = value as Record<string, unknown>
    if (v.kind === 'weeks') {
      if (!isIntBetween(v.weeks, 1, 4)) return null
      if (!isIntBetween(v.anchorEpochDay, MIN_ANCHOR_EPOCH_DAY, MAX_ANCHOR_EPOCH_DAY)) return null
      return { kind: 'weeks', weeks: v.weeks as 1 | 2 | 3 | 4, anchorEpochDay: v.anchorEpochDay }
    }
    if (v.kind === 'month') {
      if (!isIntBetween(v.startDay, 1, MAX_MONTH_START_DAY)) return null
      return { kind: 'month', startDay: v.startDay }
    }
    if (v.kind === 'custom') {
      if (!isIntBetween(v.days, 1, MAX_CUSTOM_DAYS)) return null
      if (!isIntBetween(v.anchorEpochDay, MIN_ANCHOR_EPOCH_DAY, MAX_ANCHOR_EPOCH_DAY)) return null
      return { kind: 'custom', days: v.days, anchorEpochDay: v.anchorEpochDay }
    }
    return null
  } catch {
    return null
  }
}

/** The stored setting if it is valid, otherwise the original two-week cycle. */
export function sanitizeCycleConfig(value: unknown): CycleConfig {
  return parseCycleConfig(value) ?? DEFAULT_CYCLE
}

/** The cycle that [epochDay] falls in. */
export function cycleContaining(epochDay: number, config: CycleConfig = DEFAULT_CYCLE): Cycle {
  if (config.kind === 'month') {
    const { year, month, day } = epochDayToYmd(epochDay)
    // Before this month's start day we are still in the cycle that began last month.
    const startMonth = day >= config.startDay ? month : month - 1
    // ymdToEpochDay rolls month 0 and month 13 over into the neighbouring year.
    return {
      start: ymdToEpochDay(year, startMonth, config.startDay),
      end: ymdToEpochDay(year, startMonth + 1, config.startDay),
    }
  }
  const length = config.kind === 'weeks' ? config.weeks * 7 : config.days
  // Math.floor (not truncation) is what makes days before the anchor work.
  const start = config.anchorEpochDay + Math.floor((epochDay - config.anchorEpochDay) / length) * length
  return { start, end: start + length }
}

/** The cycle right before [cycle]: it ends exactly where [cycle] starts. */
export function previousCycle(cycle: Cycle, config: CycleConfig = DEFAULT_CYCLE): Cycle {
  return cycleContaining(cycle.start - 1, config)
}

/** The cycle right after [cycle]: it starts exactly where [cycle] ends. */
export function nextCycle(cycle: Cycle, config: CycleConfig = DEFAULT_CYCLE): Cycle {
  return cycleContaining(cycle.end, config)
}

/** First day (inclusive) of the cycle containing [epochDay]. */
export function cycleStart(epochDay: number, config: CycleConfig = DEFAULT_CYCLE): number {
  return cycleContaining(epochDay, config).start
}

/** Last day (inclusive) of the cycle containing [epochDay]. */
export function cycleEnd(epochDay: number, config: CycleConfig = DEFAULT_CYCLE): number {
  return cycleContaining(epochDay, config).end - 1
}

/** "Jun 22 – Jul 5": first and last day of a cycle, for the home cards and the detail header. */
export function cycleRangeLabel(cycle: Cycle): string {
  const last = cycle.end - 1
  if (last <= cycle.start) return formatMonthDay(cycle.start) // one-day cycle
  // Around a year long, "Jun 22 – Jun 21" would be ambiguous, so spell the years out.
  if (cycle.end - cycle.start > 183) return `${formatMonthDayYear(cycle.start)} – ${formatMonthDayYear(last)}`
  return `${formatMonthDay(cycle.start)} – ${formatMonthDay(last)}`
}

/** 1 -> "1st", 22 -> "22nd" */
export function ordinal(n: number): string {
  const lastTwo = n % 100
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}

/** The setting in a few words, for the Settings row: "Every 2 weeks". */
export function describeCycle(config: CycleConfig): string {
  if (config.kind === 'weeks') return config.weeks === 1 ? 'Every week' : `Every ${config.weeks} weeks`
  if (config.kind === 'month') {
    return config.startDay === 1 ? 'Every month' : `Every month, from the ${ordinal(config.startDay)}`
  }
  return config.days === 1 ? 'Every day' : `Every ${config.days} days`
}

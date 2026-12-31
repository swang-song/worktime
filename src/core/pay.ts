/**
 * Pay rules ported 1:1 from PayCalculator.kt: hourly base rate with
 * Saturday/Sunday multipliers, optionally overridden per calendar day (e.g.
 * public holidays). A shift that crosses midnight is paid entirely at the rate
 * of the day it STARTED on, and its hours/earnings belong to that start day.
 *
 * Overrides are keyed by epoch day (see dates.ts). All timestamps are millis.
 */
import { dayOfWeek, epochDayOfMillis } from './dates'

export interface Shift {
  id: number
  startMillis: number
  endMillis: number | null
}

export interface Totals {
  hours: number
  earnings: number
}

const SATURDAY = 6
const SUNDAY = 0

export class PayCalculator {
  constructor(
    private readonly baseRate: number,
    private readonly saturdayMultiplier: number,
    private readonly sundayMultiplier: number,
  ) {}

  /** Default multiplier from the weekday rule (no override). */
  multiplierForDow(dow: number): number {
    if (dow === SATURDAY) return this.saturdayMultiplier
    if (dow === SUNDAY) return this.sundayMultiplier
    return 1.0
  }

  /** Effective multiplier for a day: per-day override wins over the weekday rule. */
  multiplierForDay(epochDay: number, overrides: Map<number, number>): number {
    const o = overrides.get(epochDay)
    return o !== undefined ? o : this.multiplierForDow(dayOfWeek(epochDay))
  }

  rateFor(startMillis: number, overrides: Map<number, number> = new Map()): number {
    return this.baseRate * this.multiplierForDay(epochDayOfMillis(startMillis), overrides)
  }

  /** Earnings for one shift; an open shift is valued up to [nowMillis]. */
  earnings(shift: Shift, nowMillis: number, overrides: Map<number, number> = new Map()): number {
    return this.hours(shift, nowMillis) * this.rateFor(shift.startMillis, overrides)
  }

  hours(shift: Shift, nowMillis: number): number {
    const end = shift.endMillis ?? nowMillis
    return Math.max(end - shift.startMillis, 0) / 3_600_000
  }

  totals(shifts: Shift[], nowMillis: number, overrides: Map<number, number> = new Map()): Totals {
    let hours = 0
    let earnings = 0
    for (const s of shifts) {
      hours += this.hours(s, nowMillis)
      earnings += this.earnings(s, nowMillis, overrides)
    }
    return { hours, earnings }
  }
}

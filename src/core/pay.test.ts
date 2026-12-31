import { describe, expect, test } from 'vitest'
import { PayCalculator, type Shift } from './pay'
import { ymdToEpochDay } from './dates'

// Mirrors PayCalculatorTest.kt. The Kotlin test used ZoneId.of("UTC"); here we
// build timestamps with the LOCAL helper so the test is zone-independent — the
// calculator reads local calendar days, and weekday of a Y/M/D is zone-agnostic.
const calc = new PayCalculator(26.5, 1.25, 1.5)

const millis = (y: number, mo: number, d: number, h: number, mi: number) =>
  new Date(y, mo - 1, d, h, mi, 0, 0).getTime()

const shift = (id: number, start: number, end: number | null): Shift => ({
  id,
  startMillis: start,
  endMillis: end,
})

describe('PayCalculator', () => {
  test('weekday rate', () => {
    // Wed 2026-07-15, 09:00-17:00 = 8h * 26.5
    const s = shift(1, millis(2026, 7, 15, 9, 0), millis(2026, 7, 15, 17, 0))
    expect(calc.earnings(s, 0)).toBeCloseTo(212.0, 9)
  })

  test('saturday rate', () => {
    const s = shift(1, millis(2026, 7, 18, 9, 0), millis(2026, 7, 18, 17, 0))
    expect(calc.earnings(s, 0)).toBeCloseTo(265.0, 9)
  })

  test('sunday rate', () => {
    const s = shift(1, millis(2026, 7, 19, 9, 0), millis(2026, 7, 19, 17, 0))
    expect(calc.earnings(s, 0)).toBeCloseTo(318.0, 9)
  })

  test('cross-midnight uses start-day rate', () => {
    // Sat 22:00 -> Sun 02:00: all 4h paid at Saturday rate
    const s = shift(1, millis(2026, 7, 18, 22, 0), millis(2026, 7, 19, 2, 0))
    expect(calc.earnings(s, 0)).toBeCloseTo(4 * 26.5 * 1.25, 9)
  })

  test('open shift valued up to now', () => {
    const start = millis(2026, 7, 15, 9, 0)
    const now = millis(2026, 7, 15, 11, 30)
    const s = shift(1, start, null)
    expect(calc.earnings(s, now)).toBeCloseTo(2.5 * 26.5, 9)
    expect(calc.hours(s, now)).toBeCloseTo(2.5, 9)
  })

  test('day override beats weekday rule', () => {
    const s = shift(1, millis(2026, 7, 15, 9, 0), millis(2026, 7, 15, 17, 0))
    const overrides = new Map([[ymdToEpochDay(2026, 7, 15), 2.0]])
    expect(calc.earnings(s, 0, overrides)).toBeCloseTo(8 * 26.5 * 2.0, 9)
    // Saturday override can also lower the rate
    const sat = shift(2, millis(2026, 7, 18, 9, 0), millis(2026, 7, 18, 17, 0))
    const satOverride = new Map([[ymdToEpochDay(2026, 7, 18), 1.0]])
    expect(calc.earnings(sat, 0, satOverride)).toBeCloseTo(8 * 26.5 * 1.0, 9)
  })

  test('totals sum across shifts', () => {
    const shifts = [
      shift(1, millis(2026, 7, 15, 9, 0), millis(2026, 7, 15, 12, 0)),
      shift(2, millis(2026, 7, 15, 13, 0), millis(2026, 7, 15, 17, 0)),
    ]
    const t = calc.totals(shifts, 0)
    expect(t.hours).toBeCloseTo(7.0, 9)
    expect(t.earnings).toBeCloseTo(7 * 26.5, 9)
  })
})

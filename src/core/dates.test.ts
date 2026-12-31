import { describe, expect, test } from 'vitest'
import { epochDayToYmd, formatMonthDayYear, fromDateInput, toDateInput, ymdToEpochDay } from './dates'

const d = (y: number, m: number, day: number) => ymdToEpochDay(y, m, day)

describe('date <input> values', () => {
  test('toDateInput writes YYYY-MM-DD', () => {
    expect(toDateInput(d(2026, 6, 22))).toBe('2026-06-22')
    expect(toDateInput(d(2026, 12, 7))).toBe('2026-12-07')
    expect(toDateInput(d(2028, 2, 29))).toBe('2028-02-29')
    expect(toDateInput(0)).toBe('1970-01-01')
    expect(toDateInput(d(2199, 12, 31))).toBe('2199-12-31')
  })

  test('fromDateInput reads it back, for every day across many years', () => {
    for (let day = d(1999, 12, 25); day <= d(2041, 1, 5); day++) {
      if (fromDateInput(toDateInput(day)) !== day) throw new Error(`round trip failed for epoch day ${day}`)
    }
    expect(fromDateInput('2026-06-22')).toBe(d(2026, 6, 22))
    expect(fromDateInput(' 2026-06-22 ')).toBe(d(2026, 6, 22))
  })

  test('fromDateInput refuses anything that is not a real date', () => {
    for (const value of [
      '',
      ' ',
      'today',
      '2026',
      '2026-06',
      '2026-6-22',
      '22/06/2026',
      '2026-06-22T10:00',
      '2026-02-29', // not a leap year
      '2026-02-31',
      '2026-04-31',
      '2026-13-01',
      '2026-00-10',
      '2026-06-00',
      '2026-06-32',
      '0000-00-00',
      '20260-06-22',
      '-2026-06-22',
      '2026-06-22; DROP',
    ]) {
      expect(fromDateInput(value)).toBeNull()
    }
  })

  test('a date that parses is always a whole epoch day', () => {
    const day = fromDateInput('2028-02-29')!
    expect(Number.isInteger(day)).toBe(true)
    expect(epochDayToYmd(day)).toEqual({ year: 2028, month: 2, day: 29 })
  })
})

describe('formatMonthDayYear', () => {
  test('adds the year to the short date', () => {
    expect(formatMonthDayYear(d(2026, 6, 22))).toBe('Jun 22, 2026')
    expect(formatMonthDayYear(d(2027, 1, 1))).toBe('Jan 1, 2027')
  })
})

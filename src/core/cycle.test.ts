import { describe, expect, test } from 'vitest'
import {
  ANCHOR_EPOCH_DAY,
  CYCLE_DAYS,
  DEFAULT_CYCLE,
  MAX_ANCHOR_EPOCH_DAY,
  cycleContaining,
  cycleEnd,
  cycleRangeLabel,
  cycleStart,
  describeCycle,
  nextCycle,
  ordinal,
  parseCycleConfig,
  previousCycle,
  sanitizeCycleConfig,
  type Cycle,
  type CycleConfig,
} from './cycle'
import { dayOfWeek, epochDayToYmd, formatMonthDay, ymdToEpochDay } from './dates'
import * as mainCycle from './__fixtures__/mainCycle'

// Mirrors CycleCalendarTest.kt. Dates in as epoch days, compared as epoch days.
const d = (y: number, m: number, day: number) => ymdToEpochDay(y, m, day)

describe('CycleCalendar', () => {
  test('anchor day is its own cycle start', () => {
    expect(cycleStart(d(2026, 6, 22))).toBe(d(2026, 6, 22))
  })

  test('last day of anchor cycle', () => {
    // 2026-06-22 .. 2026-07-05 is one cycle
    expect(cycleStart(d(2026, 7, 5))).toBe(d(2026, 6, 22))
    expect(cycleEnd(d(2026, 6, 22))).toBe(d(2026, 7, 5))
  })

  test('next cycle starts Jul 6', () => {
    expect(cycleStart(d(2026, 7, 6))).toBe(d(2026, 7, 6))
    expect(cycleStart(d(2026, 7, 15))).toBe(d(2026, 7, 6))
    expect(cycleEnd(d(2026, 7, 15))).toBe(d(2026, 7, 19))
  })

  test('dates before anchor still work', () => {
    expect(cycleStart(d(2026, 6, 21))).toBe(d(2026, 6, 8))
    expect(cycleStart(d(2026, 6, 8))).toBe(d(2026, 6, 8))
    expect(cycleStart(d(2026, 6, 7))).toBe(d(2026, 5, 25))
  })
})

// --- the default must be the old fixed cycle, exactly -------------------------

describe('DEFAULT_CYCLE is the cycle the app always had', () => {
  // mainCycle is the cycle code from main, verbatim. Sixteen years of days,
  // eight on each side of the anchor.
  const FROM = d(2018, 1, 1)
  const TO = d(2034, 12, 31)

  test('the old constants are unchanged', () => {
    expect(ANCHOR_EPOCH_DAY).toBe(mainCycle.ANCHOR_EPOCH_DAY)
    expect(CYCLE_DAYS).toBe(mainCycle.CYCLE_DAYS)
    expect(DEFAULT_CYCLE).toEqual({ kind: 'weeks', weeks: 2, anchorEpochDay: d(2026, 6, 22) })
    expect(Object.isFrozen(DEFAULT_CYCLE)).toBe(true)
  })

  test('cycleStart / cycleEnd give what main gives, for every day', () => {
    for (let day = FROM; day <= TO; day++) {
      const start = mainCycle.cycleStart(day)
      const end = mainCycle.cycleEnd(day)
      // called the old way, with one argument
      if (cycleStart(day) !== start || cycleEnd(day) !== end) {
        throw new Error(`differs from main on epoch day ${day}`)
      }
      // and with the default passed explicitly
      if (cycleStart(day, DEFAULT_CYCLE) !== start || cycleEnd(day, DEFAULT_CYCLE) !== end) {
        throw new Error(`differs from main on epoch day ${day} (explicit default)`)
      }
    }
    expect(TO - FROM).toBeGreaterThan(6000)
  })

  test('this cycle and last cycle are the ranges main\'s home screen used, for every day', () => {
    for (let day = FROM; day <= TO; day++) {
      // main: thisStart = cycleStart(today); lastStart = thisStart - CYCLE_DAYS;
      //       this cycle = [thisStart, thisStart + CYCLE_DAYS), last = [lastStart, thisStart)
      const thisStart = mainCycle.cycleStart(day)
      const lastStart = thisStart - mainCycle.CYCLE_DAYS
      const thisCycle = cycleContaining(day, sanitizeCycleConfig(undefined))
      const lastCycle = previousCycle(thisCycle, sanitizeCycleConfig(undefined))
      if (
        thisCycle.start !== thisStart ||
        thisCycle.end !== thisStart + mainCycle.CYCLE_DAYS ||
        lastCycle.start !== lastStart ||
        lastCycle.end !== thisStart
      ) {
        throw new Error(`differs from main on epoch day ${day}`)
      }
    }
  })

  test('the card label is the text main showed, for every day', () => {
    for (let day = FROM; day <= TO; day++) {
      const start = mainCycle.cycleStart(day)
      // main: `${formatMonthDay(start)} – ${formatMonthDay(start + CYCLE_DAYS - 1)}`
      const expected = `${formatMonthDay(start)} – ${formatMonthDay(start + mainCycle.CYCLE_DAYS - 1)}`
      if (cycleRangeLabel(cycleContaining(day)) !== expected) throw new Error(`label differs on epoch day ${day}`)
    }
    expect(cycleRangeLabel(cycleContaining(d(2026, 6, 25)))).toBe('Jun 22 – Jul 5')
    expect(cycleRangeLabel(cycleContaining(d(2026, 12, 25)))).toBe('Dec 21 – Jan 3')
  })
})

// --- cycle maths --------------------------------------------------------------

const weeks = (n: 1 | 2 | 3 | 4, anchor = ANCHOR_EPOCH_DAY): CycleConfig => ({
  kind: 'weeks',
  weeks: n,
  anchorEpochDay: anchor,
})
const month = (startDay: number): CycleConfig => ({ kind: 'month', startDay })
const custom = (days: number, anchor = ANCHOR_EPOCH_DAY): CycleConfig => ({
  kind: 'custom',
  days,
  anchorEpochDay: anchor,
})
const range = (from: [number, number, number], toExclusive: [number, number, number]): Cycle => ({
  start: d(...from),
  end: d(...toExclusive),
})

describe('week cycles', () => {
  test('1 week from the anchor Monday', () => {
    expect(cycleContaining(d(2026, 6, 22), weeks(1))).toEqual(range([2026, 6, 22], [2026, 6, 29]))
    expect(cycleContaining(d(2026, 6, 28), weeks(1))).toEqual(range([2026, 6, 22], [2026, 6, 29]))
    expect(cycleContaining(d(2026, 6, 29), weeks(1))).toEqual(range([2026, 6, 29], [2026, 7, 6]))
    expect(cycleContaining(d(2026, 6, 21), weeks(1))).toEqual(range([2026, 6, 15], [2026, 6, 22]))
  })

  test('2 weeks is the default cycle', () => {
    expect(cycleContaining(d(2026, 7, 15), weeks(2))).toEqual(range([2026, 7, 6], [2026, 7, 20]))
    expect(cycleContaining(d(2026, 7, 15), weeks(2))).toEqual(cycleContaining(d(2026, 7, 15)))
  })

  test('3 weeks', () => {
    expect(cycleContaining(d(2026, 6, 22), weeks(3))).toEqual(range([2026, 6, 22], [2026, 7, 13]))
    expect(cycleContaining(d(2026, 7, 12), weeks(3))).toEqual(range([2026, 6, 22], [2026, 7, 13]))
    expect(cycleContaining(d(2026, 7, 13), weeks(3))).toEqual(range([2026, 7, 13], [2026, 8, 3]))
    expect(cycleContaining(d(2026, 6, 21), weeks(3))).toEqual(range([2026, 6, 1], [2026, 6, 22]))
  })

  test('4 weeks', () => {
    expect(cycleContaining(d(2026, 7, 19), weeks(4))).toEqual(range([2026, 6, 22], [2026, 7, 20]))
    expect(cycleContaining(d(2026, 7, 20), weeks(4))).toEqual(range([2026, 7, 20], [2026, 8, 17]))
    expect(cycleContaining(d(2026, 6, 21), weeks(4))).toEqual(range([2026, 5, 25], [2026, 6, 22]))
  })

  test('every week cycle starts on the anchor\'s weekday and has whole weeks', () => {
    const thursday = d(2026, 11, 5)
    expect(dayOfWeek(thursday)).toBe(4)
    for (const n of [1, 2, 3, 4] as const) {
      for (let day = d(2024, 1, 1); day <= d(2029, 1, 1); day += 5) {
        const c = cycleContaining(day, weeks(n, thursday))
        expect(c.end - c.start).toBe(7 * n)
        expect(dayOfWeek(c.start)).toBe(4)
        expect(Math.abs((c.start - thursday) % (7 * n))).toBe(0)
      }
    }
  })

  test('the anchor may be any day in a cycle grid: same grid, same cycles', () => {
    // Anchoring 2 weeks on a later cycle start changes nothing.
    for (let day = d(2025, 1, 1); day <= d(2028, 1, 1); day++) {
      expect(cycleContaining(day, weeks(2, d(2026, 12, 7)))).toEqual(cycleContaining(day, DEFAULT_CYCLE))
    }
  })
})

describe('month cycles', () => {
  test('start day 1 is the calendar month', () => {
    expect(cycleContaining(d(2026, 12, 15), month(1))).toEqual(range([2026, 12, 1], [2027, 1, 1]))
    expect(cycleContaining(d(2026, 12, 1), month(1))).toEqual(range([2026, 12, 1], [2027, 1, 1]))
    expect(cycleContaining(d(2026, 12, 31), month(1))).toEqual(range([2026, 12, 1], [2027, 1, 1]))
    expect(cycleContaining(d(2027, 1, 1), month(1))).toEqual(range([2027, 1, 1], [2027, 2, 1]))
  })

  test('start day 1: February, in a normal year and a leap year', () => {
    const feb2026 = cycleContaining(d(2026, 2, 10), month(1))
    expect(feb2026).toEqual(range([2026, 2, 1], [2026, 3, 1]))
    expect(feb2026.end - feb2026.start).toBe(28)

    const feb2028 = cycleContaining(d(2028, 2, 29), month(1))
    expect(feb2028).toEqual(range([2028, 2, 1], [2028, 3, 1]))
    expect(feb2028.end - feb2028.start).toBe(29)
  })

  test('start day 15 runs from the 15th to the 14th', () => {
    expect(cycleContaining(d(2026, 7, 15), month(15))).toEqual(range([2026, 7, 15], [2026, 8, 15]))
    expect(cycleContaining(d(2026, 8, 14), month(15))).toEqual(range([2026, 7, 15], [2026, 8, 15]))
    expect(cycleContaining(d(2026, 7, 14), month(15))).toEqual(range([2026, 6, 15], [2026, 7, 15]))
  })

  test('start day 15 across the year boundary', () => {
    expect(cycleContaining(d(2026, 12, 15), month(15))).toEqual(range([2026, 12, 15], [2027, 1, 15]))
    expect(cycleContaining(d(2026, 12, 31), month(15))).toEqual(range([2026, 12, 15], [2027, 1, 15]))
    expect(cycleContaining(d(2027, 1, 1), month(15))).toEqual(range([2026, 12, 15], [2027, 1, 15]))
    expect(cycleContaining(d(2027, 1, 14), month(15))).toEqual(range([2026, 12, 15], [2027, 1, 15]))
    expect(cycleContaining(d(2027, 1, 15), month(15))).toEqual(range([2027, 1, 15], [2027, 2, 15]))
  })

  test('start day 15 around February, normal and leap year', () => {
    const normal = cycleContaining(d(2026, 2, 20), month(15))
    expect(normal).toEqual(range([2026, 2, 15], [2026, 3, 15]))
    expect(normal.end - normal.start).toBe(28)
    const leap = cycleContaining(d(2028, 2, 29), month(15))
    expect(leap).toEqual(range([2028, 2, 15], [2028, 3, 15]))
    expect(leap.end - leap.start).toBe(29)
  })

  test('start day 28: every month has one, February included', () => {
    expect(cycleContaining(d(2027, 2, 27), month(28))).toEqual(range([2027, 1, 28], [2027, 2, 28]))
    const feb = cycleContaining(d(2027, 2, 28), month(28))
    expect(feb).toEqual(range([2027, 2, 28], [2027, 3, 28]))
    expect(feb.end - feb.start).toBe(28)

    // leap year: Feb 29 exists and belongs to the cycle that started on the 28th
    const leap = cycleContaining(d(2028, 2, 29), month(28))
    expect(leap).toEqual(range([2028, 2, 28], [2028, 3, 28]))
    expect(leap.end - leap.start).toBe(29)
  })

  test('start day 28 across the year boundary', () => {
    expect(cycleContaining(d(2026, 12, 27), month(28))).toEqual(range([2026, 11, 28], [2026, 12, 28]))
    expect(cycleContaining(d(2026, 12, 28), month(28))).toEqual(range([2026, 12, 28], [2027, 1, 28]))
    expect(cycleContaining(d(2027, 1, 27), month(28))).toEqual(range([2026, 12, 28], [2027, 1, 28]))
  })

  test('every month cycle starts on its start day and is 28 to 31 days long', () => {
    for (const startDay of [1, 2, 15, 27, 28]) {
      for (let day = d(2019, 1, 1); day <= d(2033, 1, 1); day++) {
        const c = cycleContaining(day, month(startDay))
        const length = c.end - c.start
        if (epochDayToYmd(c.start).day !== startDay || epochDayToYmd(c.end).day !== startDay) {
          throw new Error(`start day ${startDay}: wrong boundary for epoch day ${day}`)
        }
        if (length < 28 || length > 31) throw new Error(`start day ${startDay}: length ${length}`)
      }
    }
  })
})

describe('custom cycles', () => {
  test('1 day: every day is its own cycle', () => {
    expect(cycleContaining(d(2026, 12, 15), custom(1))).toEqual(range([2026, 12, 15], [2026, 12, 16]))
    expect(cycleContaining(d(2020, 2, 29), custom(1))).toEqual(range([2020, 2, 29], [2020, 3, 1]))
  })

  test('10 days', () => {
    const anchor = d(2026, 12, 1)
    expect(cycleContaining(d(2026, 12, 1), custom(10, anchor))).toEqual(range([2026, 12, 1], [2026, 12, 11]))
    expect(cycleContaining(d(2026, 12, 10), custom(10, anchor))).toEqual(range([2026, 12, 1], [2026, 12, 11]))
    expect(cycleContaining(d(2026, 12, 11), custom(10, anchor))).toEqual(range([2026, 12, 11], [2026, 12, 21]))
    expect(cycleContaining(d(2026, 12, 30), custom(10, anchor))).toEqual(range([2026, 12, 21], [2026, 12, 31]))
    expect(cycleContaining(d(2026, 12, 31), custom(10, anchor))).toEqual(range([2026, 12, 31], [2027, 1, 10]))
  })

  test('30 days', () => {
    const anchor = d(2026, 1, 1)
    expect(cycleContaining(d(2026, 1, 30), custom(30, anchor))).toEqual(range([2026, 1, 1], [2026, 1, 31]))
    expect(cycleContaining(d(2026, 1, 31), custom(30, anchor))).toEqual(range([2026, 1, 31], [2026, 3, 2]))
  })

  test('366 days', () => {
    const anchor = d(2026, 1, 1)
    expect(cycleContaining(d(2026, 12, 31), custom(366, anchor))).toEqual(range([2026, 1, 1], [2027, 1, 2]))
    expect(cycleContaining(d(2027, 1, 1), custom(366, anchor))).toEqual(range([2026, 1, 1], [2027, 1, 2]))
    expect(cycleContaining(d(2027, 1, 2), custom(366, anchor))).toEqual(range([2027, 1, 2], [2028, 1, 3]))
  })

  test('dates before the anchor', () => {
    const anchor = d(2026, 12, 1)
    expect(cycleContaining(d(2026, 11, 30), custom(10, anchor))).toEqual(range([2026, 11, 21], [2026, 12, 1]))
    expect(cycleContaining(d(2026, 11, 21), custom(10, anchor))).toEqual(range([2026, 11, 21], [2026, 12, 1]))
    expect(cycleContaining(d(2026, 11, 20), custom(10, anchor))).toEqual(range([2026, 11, 11], [2026, 11, 21]))
    expect(cycleContaining(d(2025, 12, 31), custom(366, d(2026, 1, 1)))).toEqual(range([2024, 12, 31], [2026, 1, 1]))
    expect(cycleContaining(d(1999, 12, 31), custom(1, anchor))).toEqual(range([1999, 12, 31], [2000, 1, 1]))
    // far before the anchor, the grid still lines up with it
    const early = cycleContaining(d(2001, 5, 5), custom(10, anchor))
    expect((anchor - early.start) % 10).toBe(0)
    expect(early.start <= d(2001, 5, 5) && d(2001, 5, 5) < early.end).toBe(true)
  })
})

describe('cycles tile the calendar: no gaps, no overlaps', () => {
  const configs: [string, CycleConfig, (length: number) => boolean][] = [
    ['default', DEFAULT_CYCLE, (n) => n === 14],
    ['1 week', weeks(1), (n) => n === 7],
    ['2 weeks from a Thursday', weeks(2, d(2026, 11, 5)), (n) => n === 14],
    ['3 weeks', weeks(3), (n) => n === 21],
    ['4 weeks', weeks(4), (n) => n === 28],
    ['month from the 1st', month(1), (n) => n >= 28 && n <= 31],
    ['month from the 15th', month(15), (n) => n >= 28 && n <= 31],
    ['month from the 28th', month(28), (n) => n >= 28 && n <= 31],
    ['every day', custom(1), (n) => n === 1],
    ['10 days', custom(10, d(2026, 12, 1)), (n) => n === 10],
    ['30 days', custom(30), (n) => n === 30],
    ['366 days', custom(366), (n) => n === 366],
    ['7 days, anchored far in the future', custom(7, MAX_ANCHOR_EPOCH_DAY), (n) => n === 7],
    ['7 days, anchored in 1970', custom(7, 0), (n) => n === 7],
  ]

  test.each(configs)('%s', (_name, config, lengthOk) => {
    // Day by day across ten years, four before the anchor and six after.
    const FROM = d(2022, 1, 1)
    const TO = d(2032, 12, 31)
    let current = cycleContaining(FROM, config)
    let cyclesSeen = 1
    for (let day = FROM; day <= TO; day++) {
      const c = cycleContaining(day, config)
      // the day is inside the cycle it is said to be in
      if (!(c.start <= day && day < c.end)) throw new Error(`day ${day} is outside its own cycle`)
      if (!lengthOk(c.end - c.start)) throw new Error(`unexpected length ${c.end - c.start} at day ${day}`)
      if (c.start !== current.start || c.end !== current.end) {
        // a new cycle begins exactly where the previous one ended
        if (c.start !== current.end) throw new Error(`gap or overlap at day ${day}`)
        if (day !== c.start) throw new Error(`cycle changed in the middle at day ${day}`)
        current = c
        cyclesSeen++
      }
      // every day of a cycle maps to the same cycle, and its neighbours touch it
      const prev = previousCycle(c, config)
      const next = nextCycle(c, config)
      if (prev.end !== c.start || next.start !== c.end) throw new Error(`neighbours do not touch at day ${day}`)
      if (prev.start >= prev.end || next.start >= next.end) throw new Error(`empty neighbour at day ${day}`)
    }
    expect(cyclesSeen).toBeGreaterThan(9)

    // Walking forwards and backwards cycle by cycle lands on the same cycles.
    const start = cycleContaining(d(2026, 12, 15), config)
    let walker = start
    for (let i = 0; i < 40; i++) walker = nextCycle(walker, config)
    for (let i = 0; i < 40; i++) walker = previousCycle(walker, config)
    expect(walker).toEqual(start)
    for (let i = 0; i < 40; i++) walker = previousCycle(walker, config)
    for (let i = 0; i < 40; i++) walker = nextCycle(walker, config)
    expect(walker).toEqual(start)
  })
})

// --- validation -----------------------------------------------------------------

describe('parseCycleConfig / sanitizeCycleConfig', () => {
  test('valid settings come back as clean copies', () => {
    const valid: CycleConfig[] = [
      weeks(1),
      weeks(2),
      weeks(3),
      weeks(4),
      weeks(2, 0),
      weeks(2, MAX_ANCHOR_EPOCH_DAY),
      month(1),
      month(15),
      month(28),
      custom(1),
      custom(10),
      custom(366),
    ]
    for (const config of valid) {
      const parsed = parseCycleConfig(config)
      expect(parsed).toEqual(config)
      expect(parsed).not.toBe(config)
      expect(sanitizeCycleConfig(config)).toEqual(config)
      // and they survive being stored as JSON
      expect(parseCycleConfig(JSON.parse(JSON.stringify(config)))).toEqual(config)
    }
  })

  test('extra fields are dropped', () => {
    expect(parseCycleConfig({ kind: 'month', startDay: 15, weeks: 2, anchorEpochDay: 5, junk: [] })).toEqual({
      kind: 'month',
      startDay: 15,
    })
    expect(Object.keys(parseCycleConfig({ kind: 'weeks', weeks: 2, anchorEpochDay: 20626, days: 3 })!)).toEqual([
      'kind',
      'weeks',
      'anchorEpochDay',
    ])
  })

  test('anything else is rejected, and sanitising it gives the default cycle', () => {
    const A = ANCHOR_EPOCH_DAY
    const garbage: unknown[] = [
      undefined,
      null,
      0,
      14,
      NaN,
      Infinity,
      '',
      'weeks',
      true,
      [],
      [weeks(2)],
      {},
      () => weeks(2),
      Symbol('weeks'),
      { kind: 'weeks' },
      { kind: 'Weeks', weeks: 2, anchorEpochDay: A },
      { kind: 'fortnight', weeks: 2, anchorEpochDay: A },
      { kind: ['weeks'], weeks: 2, anchorEpochDay: A },
      { weeks: 2, anchorEpochDay: A },
      { kind: 'weeks', weeks: 0, anchorEpochDay: A },
      { kind: 'weeks', weeks: 5, anchorEpochDay: A },
      { kind: 'weeks', weeks: -2, anchorEpochDay: A },
      { kind: 'weeks', weeks: 2.5, anchorEpochDay: A },
      { kind: 'weeks', weeks: '2', anchorEpochDay: A },
      { kind: 'weeks', weeks: NaN, anchorEpochDay: A },
      { kind: 'weeks', weeks: Infinity, anchorEpochDay: A },
      { kind: 'weeks', weeks: null, anchorEpochDay: A },
      { kind: 'weeks', weeks: 2 },
      { kind: 'weeks', weeks: 2, anchorEpochDay: null },
      { kind: 'weeks', weeks: 2, anchorEpochDay: NaN },
      { kind: 'weeks', weeks: 2, anchorEpochDay: Infinity },
      { kind: 'weeks', weeks: 2, anchorEpochDay: -Infinity },
      { kind: 'weeks', weeks: 2, anchorEpochDay: -1 },
      { kind: 'weeks', weeks: 2, anchorEpochDay: A + 0.5 },
      { kind: 'weeks', weeks: 2, anchorEpochDay: MAX_ANCHOR_EPOCH_DAY + 1 },
      { kind: 'weeks', weeks: 2, anchorEpochDay: Number.MAX_SAFE_INTEGER },
      { kind: 'weeks', weeks: 2, anchorEpochDay: 1e308 },
      { kind: 'weeks', weeks: 2, anchorEpochDay: String(A) },
      { kind: 'weeks', weeks: 2, anchorEpochDay: new Date() },
      { kind: 'month' },
      { kind: 'month', startDay: 0 },
      { kind: 'month', startDay: 29 },
      { kind: 'month', startDay: 31 },
      { kind: 'month', startDay: -15 },
      { kind: 'month', startDay: 1.5 },
      { kind: 'month', startDay: '1' },
      { kind: 'month', startDay: NaN },
      { kind: 'month', startDay: Infinity },
      { kind: 'month', startDay: null },
      { kind: 'custom', anchorEpochDay: A },
      { kind: 'custom', days: 0, anchorEpochDay: A },
      { kind: 'custom', days: -10, anchorEpochDay: A },
      { kind: 'custom', days: 367, anchorEpochDay: A },
      { kind: 'custom', days: 1e9, anchorEpochDay: A },
      { kind: 'custom', days: 10.5, anchorEpochDay: A },
      { kind: 'custom', days: '10', anchorEpochDay: A },
      { kind: 'custom', days: NaN, anchorEpochDay: A },
      { kind: 'custom', days: Infinity, anchorEpochDay: A },
      { kind: 'custom', days: 10 },
      { kind: 'custom', days: 10, anchorEpochDay: NaN },
      { kind: 'custom', days: 10, anchorEpochDay: '2026-06-22' },
    ]
    for (const value of garbage) {
      expect(parseCycleConfig(value)).toBeNull()
      expect(sanitizeCycleConfig(value)).toBe(DEFAULT_CYCLE)
    }
  })

  test('hostile objects cannot make it throw', () => {
    const throwing = {
      get kind(): string {
        throw new Error('boom')
      },
    }
    const proxy = new Proxy(
      {},
      {
        get() {
          throw new Error('boom')
        },
      },
    )
    expect(parseCycleConfig(throwing)).toBeNull()
    expect(parseCycleConfig(proxy)).toBeNull()
    expect(sanitizeCycleConfig(proxy)).toBe(DEFAULT_CYCLE)
  })

  test('a sanitised setting always yields a usable cycle', () => {
    for (const value of [undefined, null, {}, { kind: 'custom', days: 0, anchorEpochDay: NaN }, weeks(3), month(28)]) {
      const c = cycleContaining(d(2026, 12, 15), sanitizeCycleConfig(value))
      expect(Number.isInteger(c.start) && Number.isInteger(c.end)).toBe(true)
      expect(c.start <= d(2026, 12, 15) && d(2026, 12, 15) < c.end).toBe(true)
    }
  })
})

// --- labels ----------------------------------------------------------------------

describe('labels', () => {
  test('cycleRangeLabel shows the first and the last day', () => {
    expect(cycleRangeLabel(cycleContaining(d(2026, 12, 15), month(1)))).toBe('Dec 1 – Dec 31')
    expect(cycleRangeLabel(cycleContaining(d(2026, 12, 15), month(15)))).toBe('Dec 15 – Jan 14')
    expect(cycleRangeLabel(cycleContaining(d(2026, 12, 15), weeks(1)))).toBe('Dec 14 – Dec 20')
    expect(cycleRangeLabel(cycleContaining(d(2026, 12, 15), weeks(4)))).toBe('Dec 7 – Jan 3')
  })

  test('a one-day cycle is just that day', () => {
    expect(cycleRangeLabel(cycleContaining(d(2026, 12, 15), custom(1)))).toBe('Dec 15')
  })

  test('a cycle around a year long spells out the years', () => {
    expect(cycleRangeLabel(cycleContaining(d(2026, 12, 15), custom(366, d(2026, 6, 22))))).toBe(
      'Jun 22, 2026 – Jun 22, 2027',
    )
    expect(cycleRangeLabel(cycleContaining(d(2026, 12, 15), custom(365, d(2026, 1, 1))))).toBe(
      'Jan 1, 2026 – Dec 31, 2026',
    )
  })

  test('describeCycle', () => {
    expect(describeCycle(DEFAULT_CYCLE)).toBe('Every 2 weeks')
    expect(describeCycle(weeks(1))).toBe('Every week')
    expect(describeCycle(weeks(3))).toBe('Every 3 weeks')
    expect(describeCycle(weeks(4))).toBe('Every 4 weeks')
    expect(describeCycle(month(1))).toBe('Every month')
    expect(describeCycle(month(15))).toBe('Every month, from the 15th')
    expect(describeCycle(month(22))).toBe('Every month, from the 22nd')
    expect(describeCycle(custom(1))).toBe('Every day')
    expect(describeCycle(custom(10))).toBe('Every 10 days')
  })

  test('ordinal', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 24, 28].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
      '24th',
      '28th',
    ])
  })
})

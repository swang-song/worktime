/**
 * The pay-cycle setting next to everything else in the store: saving one thing
 * must never drop another, backups carry the cycle, and changing the cycle
 * only regroups records — it never rewrites them.
 */
import { afterEach, describe, expect, test, vi } from 'vitest'
import { DEFAULT_CYCLE, cycleContaining, nextCycle, type CycleConfig } from './cycle'
import { startOfDayMillis, ymdToEpochDay } from './dates'
import {
  FIXTURE_NOW,
  MemoryStorage,
  STORAGE_KEY,
  allOverrides,
  allShifts,
  at,
  openMainApp,
  openNewApp,
  useMainAppForHalfAYear,
} from './__fixtures__/harness'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const d = (y: number, m: number, day: number) => ymdToEpochDay(y, m, day)

const MONTH_15: CycleConfig = { kind: 'month', startDay: 15 }
const TEN_DAYS: CycleConfig = { kind: 'custom', days: 10, anchorEpochDay: d(2026, 12, 1) }
const THREE_WEEKS: CycleConfig = { kind: 'weeks', weeks: 3, anchorEpochDay: d(2026, 6, 22) }

describe('saving settings', () => {
  test('a settings key this version does not know survives loading and saving', async () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify({ shifts: [], nextId: 1, overrides: {}, settings: { baseRate: 30, theme: 'dark' } }))
    const store = await openNewApp(storage)
    store.saveSettings(31, 1.3, 1.6)
    store.saveCycle(MONTH_15)
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).settings).toMatchObject({ baseRate: 31, theme: 'dark', cycle: MONTH_15 })
  })

  test('saving the rates keeps the cycle', async () => {
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    expect(store.saveCycle(MONTH_15)).toBe(true)
    store.saveSettings(30, 1.3, 1.6)

    expect(store.cycleConfig()).toEqual(MONTH_15)
    expect([store.baseRate(), store.satMult(), store.sunMult()]).toEqual([30, 1.3, 1.6])

    const reopened = await openNewApp(storage)
    expect(reopened.cycleConfig()).toEqual(MONTH_15)
    expect([reopened.baseRate(), reopened.satMult(), reopened.sunMult()]).toEqual([30, 1.3, 1.6])
  })

  test('saving the cycle keeps the rates', async () => {
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    store.saveSettings(30, 1.3, 1.6)
    expect(store.saveCycle(TEN_DAYS)).toBe(true)

    expect([store.baseRate(), store.satMult(), store.sunMult()]).toEqual([30, 1.3, 1.6])
    expect(store.cycleConfig()).toEqual(TEN_DAYS)

    const reopened = await openNewApp(storage)
    expect([reopened.baseRate(), reopened.satMult(), reopened.sunMult()]).toEqual([30, 1.3, 1.6])
    expect(reopened.cycleConfig()).toEqual(TEN_DAYS)
  })

  test('every kind of cycle survives a reload', async () => {
    const configs: CycleConfig[] = [
      { kind: 'weeks', weeks: 1, anchorEpochDay: d(2026, 6, 22) },
      { kind: 'weeks', weeks: 2, anchorEpochDay: d(2026, 6, 25) },
      THREE_WEEKS,
      { kind: 'weeks', weeks: 4, anchorEpochDay: d(2025, 1, 6) },
      { kind: 'month', startDay: 1 },
      MONTH_15,
      { kind: 'month', startDay: 28 },
      { kind: 'custom', days: 1, anchorEpochDay: d(2026, 6, 22) },
      TEN_DAYS,
      { kind: 'custom', days: 366, anchorEpochDay: d(2026, 1, 1) },
    ]
    for (const config of configs) {
      const storage = new MemoryStorage()
      const store = await openNewApp(storage)
      expect(store.saveCycle(config)).toBe(true)
      expect((await openNewApp(storage)).cycleConfig()).toEqual(config)
    }
  })

  test('saving the default cycle explicitly is the same as never choosing one', async () => {
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    expect(store.saveCycle(DEFAULT_CYCLE)).toBe(true)
    expect((await openNewApp(storage)).cycleConfig()).toEqual(DEFAULT_CYCLE)
  })

  test('an invalid cycle is refused and nothing is written', async () => {
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    store.saveSettings(30, 1.3, 1.6)
    store.saveCycle(MONTH_15)
    const before = storage.getItem(STORAGE_KEY)

    const invalid = [
      { kind: 'weeks', weeks: 5, anchorEpochDay: d(2026, 6, 22) },
      { kind: 'weeks', weeks: 2, anchorEpochDay: NaN },
      { kind: 'weeks', weeks: 2, anchorEpochDay: Infinity },
      { kind: 'month', startDay: 0 },
      { kind: 'month', startDay: 29 },
      { kind: 'month', startDay: NaN },
      { kind: 'custom', days: 0, anchorEpochDay: d(2026, 6, 22) },
      { kind: 'custom', days: 367, anchorEpochDay: d(2026, 6, 22) },
      { kind: 'custom', days: 2.5, anchorEpochDay: d(2026, 6, 22) },
      { kind: 'custom', days: 10, anchorEpochDay: -1 },
      { kind: 'yearly' },
      null,
      undefined,
      'weeks',
    ]
    for (const config of invalid) {
      expect(store.saveCycle(config as unknown as CycleConfig)).toBe(false)
      expect(storage.getItem(STORAGE_KEY)).toBe(before)
      expect(store.cycleConfig()).toEqual(MONTH_15)
    }
  })

  test('only the known fields of a cycle are stored', async () => {
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    const noisy = { kind: 'month', startDay: 15, weeks: 2, anchorEpochDay: 1, extra: 'x' } as unknown as CycleConfig
    expect(store.saveCycle(noisy)).toBe(true)
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).settings.cycle).toEqual({ kind: 'month', startDay: 15 })
  })

  test('the saved cycle is stored inside settings, where older versions carry it along', async () => {
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    store.saveCycle(TEN_DAYS)
    const blob = JSON.parse(storage.getItem(STORAGE_KEY)!)
    expect(Object.keys(blob)).toEqual(['shifts', 'nextId', 'overrides', 'settings'])
    expect(blob.settings).toEqual({ baseRate: 26.5, satMult: 1.25, sunMult: 1.5, cycle: TEN_DAYS })
  })
})

describe('changing the cycle only regroups', () => {
  test('shifts and overrides are not rewritten, whatever cycle is saved', async () => {
    const storage = new MemoryStorage()
    const raw = await useMainAppForHalfAYear(storage)
    const before = JSON.parse(raw)
    const store = await openNewApp(storage)

    for (const config of [MONTH_15, TEN_DAYS, THREE_WEEKS, DEFAULT_CYCLE]) {
      expect(store.saveCycle(config)).toBe(true)
      const after = JSON.parse(storage.getItem(STORAGE_KEY)!)
      expect(JSON.stringify(after.shifts)).toBe(JSON.stringify(before.shifts))
      expect(JSON.stringify(after.overrides)).toBe(JSON.stringify(before.overrides))
      expect(after.nextId).toBe(before.nextId)
      expect(after.settings).toEqual({ ...before.settings, cycle: config })
    }
  })

  test('under any cycle, the cycles together still add up to all the pay there is', async () => {
    const storage = new MemoryStorage()
    await useMainAppForHalfAYear(storage)
    const store = await openNewApp(storage)
    const everything = store.totalsBetween(d(2026, 1, 1), d(2027, 1, 1), FIXTURE_NOW)
    expect(everything.earnings).toBeGreaterThan(30_000)

    const configs: CycleConfig[] = [
      DEFAULT_CYCLE,
      { kind: 'weeks', weeks: 1, anchorEpochDay: d(2026, 6, 24) },
      THREE_WEEKS,
      { kind: 'weeks', weeks: 4, anchorEpochDay: d(2026, 6, 22) },
      { kind: 'month', startDay: 1 },
      MONTH_15,
      { kind: 'month', startDay: 28 },
      { kind: 'custom', days: 1, anchorEpochDay: d(2026, 6, 22) },
      TEN_DAYS,
      { kind: 'custom', days: 366, anchorEpochDay: d(2026, 3, 3) },
    ]
    for (const config of configs) {
      store.saveCycle(config)
      let hours = 0
      let earnings = 0
      let shiftCount = 0
      // Walk cycle by cycle across the whole year (and a bit beyond on both sides).
      let cycle = cycleContaining(d(2026, 1, 1), store.cycleConfig())
      while (cycle.start < d(2027, 1, 1)) {
        const t = store.totalsBetween(cycle.start, cycle.end, FIXTURE_NOW)
        hours += t.hours
        earnings += t.earnings
        shiftCount += store.shiftsStartingBetween(startOfDayMillis(cycle.start), startOfDayMillis(cycle.end)).length
        cycle = nextCycle(cycle, store.cycleConfig())
      }
      // Every shift lands in exactly one cycle: none dropped, none counted twice.
      expect(shiftCount).toBe(allShifts(store).length)
      expect(hours).toBeCloseTo(everything.hours, 6)
      expect(earnings).toBeCloseTo(everything.earnings, 6)
    }
  })
})

describe('backup export and import', () => {
  test('an export contains the cycle, and importing it restores everything', async () => {
    const storage = new MemoryStorage()
    await useMainAppForHalfAYear(storage)
    const store = await openNewApp(storage)
    store.saveCycle(MONTH_15)
    store.startShift(at(2026, 12, 15, 9, 0))
    const backup = store.exportJson()
    expect(JSON.parse(backup).settings.cycle).toEqual(MONTH_15)

    // A different phone.
    const otherPhone = new MemoryStorage()
    const fresh = await openNewApp(otherPhone)
    fresh.importJson(backup)

    expect(fresh.cycleConfig()).toEqual(MONTH_15)
    expect([fresh.baseRate(), fresh.satMult(), fresh.sunMult()]).toEqual([32.5, 1.5, 2])
    expect(fresh.getOpenShift()).toEqual(store.getOpenShift())
    expect(otherPhone.getItem(STORAGE_KEY)).toBe(storage.getItem(STORAGE_KEY))

    const reopened = await openNewApp(otherPhone)
    expect(allShifts(reopened)).toEqual(allShifts(store))
    expect(allOverrides(reopened)).toEqual(allOverrides(store))
    expect(reopened.cycleConfig()).toEqual(MONTH_15)
  })

  test('importing an old backup (made before cycles existed) gives the default cycle', async () => {
    // A backup file exactly as main exports it.
    const oldPhone = new MemoryStorage()
    await useMainAppForHalfAYear(oldPhone)
    const old = await openMainApp(oldPhone)
    const oldBackup = old.exportJson()
    const expectedShifts = allShifts(old)
    const expectedOverrides = allOverrides(old)
    expect(JSON.parse(oldBackup).settings).not.toHaveProperty('cycle')

    // Imported into an app that currently has a different cycle and other data.
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    store.saveCycle(TEN_DAYS)
    store.insertShift(at(2026, 12, 1, 9, 0), at(2026, 12, 1, 10, 0))
    store.importJson(oldBackup)

    expect(store.cycleConfig()).toEqual(DEFAULT_CYCLE)
    expect(allShifts(store)).toEqual(expectedShifts)
    expect(allOverrides(store)).toEqual(expectedOverrides)
    expect([store.baseRate(), store.satMult(), store.sunMult()]).toEqual([32.5, 1.5, 2])
    // ...and the stored result is byte for byte what the old phone had.
    expect(storage.getItem(STORAGE_KEY)).toBe(oldPhone.getItem(STORAGE_KEY))
  })

  test('a backup with a garbage cycle imports with the default cycle and all its records', async () => {
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    const shift = { id: 1, startMillis: at(2026, 12, 1, 9, 0), endMillis: at(2026, 12, 1, 17, 0) }
    store.importJson(JSON.stringify({ shifts: [shift], settings: { baseRate: 30, cycle: { kind: 'weeks', weeks: 40 } } }))
    expect(store.cycleConfig()).toEqual(DEFAULT_CYCLE)
    expect(allShifts(store)).toEqual([shift])
    expect(store.baseRate()).toBe(30)
  })

  test('a file that is not a backup is refused and the current data stays', async () => {
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    store.saveCycle(MONTH_15)
    store.insertShift(at(2026, 12, 1, 9, 0), at(2026, 12, 1, 10, 0))
    const before = storage.getItem(STORAGE_KEY)

    for (const junk of ['', 'hello', 'null', '{}', '{"shifts":"none"}', '[1,2,3]']) {
      expect(() => store.importJson(junk)).toThrow()
    }
    expect(storage.getItem(STORAGE_KEY)).toBe(before)
    expect(store.cycleConfig()).toEqual(MONTH_15)
    expect(allShifts(store)).toHaveLength(1)
  })
})

describe('change notifications (what the edge glow listens to)', () => {
  test('a listener hears every saved change, and stops when unsubscribed', async () => {
    const store = await openNewApp(new MemoryStorage())
    const heard = vi.fn()
    const stop = store.subscribe(heard)

    const id = store.startShift(at(2026, 12, 15, 9, 0))
    expect(heard).toHaveBeenCalledTimes(1)
    expect(store.getOpenShift()).not.toBeNull() // already true by the time it is called
    store.endShift(id, at(2026, 12, 15, 17, 0))
    store.updateShift(id, at(2026, 12, 15, 9, 0), null)
    store.deleteShift(id)
    store.insertShift(at(2026, 12, 15, 9, 0), at(2026, 12, 15, 10, 0))
    store.setDayOverride(d(2026, 12, 25), 2)
    store.clearDayOverride(d(2026, 12, 25))
    store.saveSettings(30, 1.5, 2)
    store.saveCycle(MONTH_15)
    store.importJson(store.exportJson())
    expect(heard).toHaveBeenCalledTimes(10)

    store.saveCycle({ kind: 'month', startDay: 99 }) // refused: nothing saved, nothing announced
    expect(heard).toHaveBeenCalledTimes(10)

    stop()
    store.startShift(at(2026, 12, 16, 9, 0))
    expect(heard).toHaveBeenCalledTimes(10)
  })

  test('a listener that throws cannot break a save', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    const second = vi.fn()
    store.subscribe(() => {
      throw new Error('boom')
    })
    store.subscribe(second)

    expect(() => store.startShift(at(2026, 12, 15, 9, 0))).not.toThrow()
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).shifts).toHaveLength(1)
    expect(second).toHaveBeenCalledTimes(1)
    expect(error).toHaveBeenCalled()
  })
})

/**
 * Going backwards: data written by this version, loaded by the code that is
 * live on main today (__fixtures__/mainStore.ts is that code, verbatim).
 *
 * This happens for real — after a rollback, or on a phone where an old copy of
 * the app is still running from the service-worker cache while a newer one has
 * already written to the same storage. The old app must read every record
 * correctly and must not damage anything when it saves.
 */
import { afterEach, describe, expect, test, vi } from 'vitest'
import { DEFAULT_CYCLE, type CycleConfig } from './cycle'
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
const TEN_DAYS: CycleConfig = { kind: 'custom', days: 10, anchorEpochDay: d(2026, 12, 1) }

/** Half a year of history from main, then real use of the new version: new records, new rates, a new cycle. */
async function usedWithNewVersion() {
  const storage = new MemoryStorage()
  await useMainAppForHalfAYear(storage)
  const store = await openNewApp(storage)
  store.saveCycle(TEN_DAYS)
  store.saveSettings(35, 1.5, 2.25)
  store.insertShift(at(2026, 12, 12, 22, 0), at(2026, 12, 13, 6, 0))
  store.setDayOverride(d(2026, 12, 25), 2.5)
  const openId = store.startShift(at(2026, 12, 15, 8, 30))
  return { storage, store, openId }
}

describe('the old app reading what the new app wrote', () => {
  test('reads every shift, override and rate correctly', async () => {
    const { storage, store, openId } = await usedWithNewVersion()
    const old = await openMainApp(storage)

    expect(allShifts(old)).toEqual(allShifts(store))
    expect(allShifts(old).length).toBeGreaterThan(150)
    expect(allOverrides(old)).toEqual(allOverrides(store))
    expect(allOverrides(old).get(d(2026, 12, 25))).toBe(2.5)
    expect([old.baseRate(), old.satMult(), old.sunMult()]).toEqual([35, 1.5, 2.25])
    expect(old.getOpenShift()).toEqual({ id: openId, startMillis: at(2026, 12, 15, 8, 30), endMillis: null })
  })

  test('computes the same pay from it, for any range of days', async () => {
    const { storage, store } = await usedWithNewVersion()
    const old = await openMainApp(storage)

    const oldTotals = (from: number, to: number) =>
      old
        .calculator()
        .totals(
          old.shiftsStartingBetween(startOfDayMillis(from), startOfDayMillis(to)),
          FIXTURE_NOW,
          old.getOverridesBetween(from, to),
        )
    for (const [from, to] of [
      [d(2026, 6, 22), d(2026, 7, 6)],
      [d(2026, 4, 1), d(2026, 10, 1)],
      [d(2026, 12, 12), d(2026, 12, 13)],
      [d(2026, 12, 15), d(2026, 12, 16)],
      [d(2026, 1, 1), d(2027, 1, 1)],
    ]) {
      expect(store.totalsBetween(from, to, FIXTURE_NOW)).toEqual(oldTotals(from, to))
    }
  })

  test('the blob still has exactly the four keys the old app expects', async () => {
    const { storage } = await usedWithNewVersion()
    const blob = JSON.parse(storage.getItem(STORAGE_KEY)!)
    expect(Object.keys(blob)).toEqual(['shifts', 'nextId', 'overrides', 'settings'])
    expect(blob.settings).toEqual({ baseRate: 35, satMult: 1.5, sunMult: 2.25, cycle: TEN_DAYS })
    for (const shift of blob.shifts) expect(Object.keys(shift)).toEqual(['id', 'startMillis', 'endMillis'])
  })
})

describe('the old app saving on top of what the new app wrote', () => {
  test('clocking out, adding records and overrides in the old app keeps everything, the cycle included', async () => {
    const { storage, store, openId } = await usedWithNewVersion()
    const shiftsBefore = allShifts(store)

    const old = await openMainApp(storage)
    old.endShift(openId, at(2026, 12, 15, 17, 0))
    const addedId = old.insertShift(at(2026, 12, 16, 9, 0), at(2026, 12, 16, 12, 0))
    old.setDayOverride(d(2026, 12, 26), 2)

    const reopened = await openNewApp(storage)
    expect(reopened.cycleConfig()).toEqual(TEN_DAYS) // carried through the old app's saves
    expect([reopened.baseRate(), reopened.satMult(), reopened.sunMult()]).toEqual([35, 1.5, 2.25])
    expect(reopened.getOpenShift()).toBeNull()
    expect(allShifts(reopened)).toEqual([
      ...shiftsBefore.slice(0, -1),
      { id: openId, startMillis: at(2026, 12, 15, 8, 30), endMillis: at(2026, 12, 15, 17, 0) },
      { id: addedId, startMillis: at(2026, 12, 16, 9, 0), endMillis: at(2026, 12, 16, 12, 0) },
    ])
    expect(allOverrides(reopened).get(d(2026, 12, 25))).toBe(2.5)
    expect(allOverrides(reopened).get(d(2026, 12, 26))).toBe(2)
    // Ids handed out by the old app continue the same counter: no clashes.
    expect(new Set(allShifts(reopened).map((s) => s.id)).size).toBe(allShifts(reopened).length)
  })

  test('known limit: saving RATES in the old app resets the cycle to the default — and loses nothing else', async () => {
    // main's saveSettings() replaces the whole settings object with the three
    // rates, so a cycle chosen in the new app is forgotten. The records are
    // untouched and the app falls back to the original two-week cycle.
    const { storage, store } = await usedWithNewVersion()
    const shiftsBefore = allShifts(store)
    const overridesBefore = allOverrides(store)

    const old = await openMainApp(storage)
    old.saveSettings(36, 1.5, 2.25)

    const reopened = await openNewApp(storage)
    expect(reopened.cycleConfig()).toEqual(DEFAULT_CYCLE)
    expect(reopened.baseRate()).toBe(36)
    expect(allShifts(reopened)).toEqual(shiftsBefore)
    expect(allOverrides(reopened)).toEqual(overridesBefore)
  })

  test('switching back and forth between old and new many times never changes a record', async () => {
    const { storage, store } = await usedWithNewVersion()
    const shifts = JSON.stringify(allShifts(store))
    const overrides = JSON.stringify([...allOverrides(store)])

    for (let round = 0; round < 5; round++) {
      const old = await openMainApp(storage)
      old.setDayOverride(d(2027, 1, 1), 2.5)
      old.clearDayOverride(d(2027, 1, 1))
      const current = await openNewApp(storage)
      current.setDayOverride(d(2027, 1, 2), 2.5)
      current.clearDayOverride(d(2027, 1, 2))
      expect(JSON.stringify(allShifts(current))).toBe(shifts)
      expect(JSON.stringify([...allOverrides(current)])).toBe(overrides)
      expect(current.cycleConfig()).toEqual(TEN_DAYS)
    }
  })
})

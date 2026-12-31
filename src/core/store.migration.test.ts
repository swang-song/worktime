/**
 * What happens to data that is ALREADY on people's phones when this version
 * loads it. The stored blobs come from main's own Store code (see
 * __fixtures__/mainStore.ts), not from guesses about what it writes.
 *
 * The rule being defended: an update must never lose, change or regroup
 * anything a user has recorded.
 */
import { afterEach, describe, expect, test, vi } from 'vitest'
import { DEFAULT_CYCLE, cycleContaining, previousCycle } from './cycle'
import { startOfDayMillis, ymdToEpochDay } from './dates'
import {
  BACKUP_KEY,
  BlockedStorage,
  CORRUPT_PREFIX,
  FIXTURE_NOW,
  MemoryStorage,
  NoRoomForExtrasStorage,
  SEEN_KEY,
  STORAGE_KEY,
  allOverrides,
  allShifts,
  at,
  openMainApp,
  openNewApp,
  useMainAppForHalfAYear,
  type MainStore,
  type NewStore,
} from './__fixtures__/harness'
import * as mainCycle from './__fixtures__/mainCycle'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const d = (y: number, m: number, day: number) => ymdToEpochDay(y, m, day)

/** The cycle totals exactly as main's home screen computes them (home.ts on main, line for line). */
function mainHomeTotals(old: MainStore, today: number, now: number) {
  const totalsBetween = (fromDay: number, toDayExclusive: number) => {
    const calc = old.calculator()
    const shifts = old.shiftsStartingBetween(startOfDayMillis(fromDay), startOfDayMillis(toDayExclusive))
    const overrides = old.getOverridesBetween(fromDay, toDayExclusive)
    return calc.totals(shifts, now, overrides)
  }
  const thisStart = mainCycle.cycleStart(today)
  const lastStart = thisStart - mainCycle.CYCLE_DAYS
  return {
    thisStart,
    lastStart,
    today: totalsBetween(today, today + 1),
    thisCycle: totalsBetween(thisStart, thisStart + mainCycle.CYCLE_DAYS),
    lastCycle: totalsBetween(lastStart, thisStart),
  }
}

/** The same numbers the way this branch's home screen computes them. */
function newHomeTotals(store: NewStore, today: number, now: number) {
  const config = store.cycleConfig()
  const thisCycle = cycleContaining(today, config)
  const lastCycle = previousCycle(thisCycle, config)
  return {
    thisStart: thisCycle.start,
    lastStart: lastCycle.start,
    today: store.totalsBetween(today, today + 1, now),
    thisCycle: store.totalsBetween(thisCycle.start, thisCycle.end, now),
    lastCycle: store.totalsBetween(lastCycle.start, lastCycle.end, now),
  }
}

describe('a typical blob written by main (many shifts, overrides, custom rates)', () => {
  test('the fixture is a realistic one', async () => {
    const storage = new MemoryStorage()
    const raw = await useMainAppForHalfAYear(storage)
    const blob = JSON.parse(raw)
    expect(Object.keys(blob)).toEqual(['shifts', 'nextId', 'overrides', 'settings'])
    expect(blob.shifts.length).toBeGreaterThan(150)
    expect(Object.keys(blob.overrides)).toHaveLength(4)
    expect(blob.settings).toEqual({ baseRate: 32.5, satMult: 1.5, sunMult: 2 })
  })

  test('every shift, override and rate is read exactly as main reads it', async () => {
    const storage = new MemoryStorage()
    const raw = await useMainAppForHalfAYear(storage)
    const old = await openMainApp(storage)
    const store = await openNewApp(storage)

    expect(allShifts(store)).toEqual(allShifts(old))
    expect(allShifts(store)).toEqual([...JSON.parse(raw).shifts].sort((a, b) => a.startMillis - b.startMillis))
    expect(allOverrides(store)).toEqual(allOverrides(old))
    expect([store.baseRate(), store.satMult(), store.sunMult()]).toEqual([32.5, 1.5, 2])
    expect(store.getOpenShift()).toBeNull()
    // Loading alone writes nothing to the user's data.
    expect(storage.getItem(STORAGE_KEY)).toBe(raw)
  })

  test('what is held in memory is the stored blob, byte for byte', async () => {
    const storage = new MemoryStorage()
    const raw = await useMainAppForHalfAYear(storage)
    const store = await openNewApp(storage)
    expect(JSON.stringify(JSON.parse(store.exportJson()))).toBe(raw)
  })

  test('the default cycle applies and nothing about a cycle is written', async () => {
    const storage = new MemoryStorage()
    await useMainAppForHalfAYear(storage)
    const store = await openNewApp(storage)
    expect(store.cycleConfig()).toEqual(DEFAULT_CYCLE)
    expect(JSON.parse(store.exportJson()).settings).not.toHaveProperty('cycle')
  })

  test('today, this-cycle and last-cycle totals are identical to main on every day', async () => {
    const storage = new MemoryStorage()
    await useMainAppForHalfAYear(storage)
    const old = await openMainApp(storage)
    const store = await openNewApp(storage)

    let cyclesWithPay = 0
    // Every possible "today" from before the first record to well after the last.
    for (let today = d(2026, 3, 1); today <= d(2026, 12, 31); today++) {
      const expected = mainHomeTotals(old, today, FIXTURE_NOW)
      const actual = newHomeTotals(store, today, FIXTURE_NOW)
      expect(actual).toEqual(expected) // exact: same shifts, same arithmetic, same floats
      if (expected.thisCycle.earnings > 0) cyclesWithPay++
    }
    expect(cyclesWithPay).toBeGreaterThan(150) // the comparison was not vacuous
  })

  test('nothing is lost by load + save', async () => {
    const storage = new MemoryStorage()
    const raw = await useMainAppForHalfAYear(storage)
    const store = await openNewApp(storage)

    // A save that ends up changing nothing writes back exactly the bytes main wrote.
    store.setDayOverride(d(2026, 12, 25), 2.5)
    expect(storage.getItem(STORAGE_KEY)).not.toBe(raw)
    store.clearDayOverride(d(2026, 12, 25))
    expect(storage.getItem(STORAGE_KEY)).toBe(raw)

    // A real change adds to what was there and touches nothing else.
    const before = JSON.parse(raw)
    const id = store.startShift(at(2026, 12, 15, 9, 0))
    store.endShift(id, at(2026, 12, 15, 17, 0))
    const after = JSON.parse(storage.getItem(STORAGE_KEY)!)
    expect(after.shifts.slice(0, before.shifts.length)).toEqual(before.shifts)
    expect(after.shifts).toHaveLength(before.shifts.length + 1)
    expect(after.shifts.at(-1)).toEqual({
      id: before.nextId,
      startMillis: at(2026, 12, 15, 9, 0),
      endMillis: at(2026, 12, 15, 17, 0),
    })
    expect(after.overrides).toEqual(before.overrides)
    expect(after.settings).toEqual(before.settings)

    // And the next launch sees all of it.
    const reopened = await openNewApp(storage)
    expect(allShifts(reopened)).toHaveLength(before.shifts.length + 1)
    expect(allOverrides(reopened)).toEqual(allOverrides(store))
  })

  test('the pre-update snapshot is written once, unchanged, and never overwritten', async () => {
    const storage = new MemoryStorage()
    const raw = await useMainAppForHalfAYear(storage)
    expect(storage.getItem(BACKUP_KEY)).toBeNull() // main knows nothing about it

    const store = await openNewApp(storage)
    expect(storage.getItem(BACKUP_KEY)).toBe(raw)
    expect(storage.getItem(SEEN_KEY)).not.toBeNull()
    expect(storage.corruptCopies()).toEqual([])

    // The user carries on: new shifts, a different cycle, changed rates...
    store.startShift(at(2026, 12, 15, 9, 0))
    store.saveCycle({ kind: 'month', startDay: 15 })
    store.saveSettings(40, 1.5, 2)
    expect(storage.getItem(STORAGE_KEY)).not.toBe(raw)
    expect(storage.getItem(BACKUP_KEY)).toBe(raw)

    // ...over many launches, including one by an old cached copy of the app.
    await openNewApp(storage)
    const old = await openMainApp(storage)
    old.insertShift(at(2026, 12, 16, 9, 0), at(2026, 12, 16, 10, 0))
    await openNewApp(storage)
    await openNewApp(storage)
    expect(storage.getItem(BACKUP_KEY)).toBe(raw)
  })

  test('even if the snapshot key is somehow taken, it is left alone', async () => {
    const storage = new MemoryStorage()
    await useMainAppForHalfAYear(storage)
    storage.setItem(BACKUP_KEY, 'an earlier snapshot')
    await openNewApp(storage)
    expect(storage.getItem(BACKUP_KEY)).toBe('an earlier snapshot')
  })
})

describe('a blob with a shift still open', () => {
  async function clockedIn() {
    const storage = new MemoryStorage()
    const old = await openMainApp(storage)
    old.insertShift(at(2026, 12, 14, 9, 0), at(2026, 12, 14, 17, 30))
    const openId = old.startShift(at(2026, 12, 15, 8, 57, 13))
    return { storage, openId, raw: storage.getItem(STORAGE_KEY)! }
  }

  test('the shift is still open, with the same start', async () => {
    const { storage, openId, raw } = await clockedIn()
    const store = await openNewApp(storage)
    expect(store.getOpenShift()).toEqual({ id: openId, startMillis: at(2026, 12, 15, 8, 57, 13), endMillis: null })
    expect(storage.getItem(STORAGE_KEY)).toBe(raw)
    expect(storage.getItem(BACKUP_KEY)).toBe(raw)
  })

  test('clocking out after the update closes that same shift and no other', async () => {
    const { storage, openId } = await clockedIn()
    const store = await openNewApp(storage)
    store.endShift(store.getOpenShift()!.id, at(2026, 12, 15, 17, 2))

    expect(store.getOpenShift()).toBeNull()
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).shifts).toEqual([
      { id: 1, startMillis: at(2026, 12, 14, 9, 0), endMillis: at(2026, 12, 14, 17, 30) },
      { id: openId, startMillis: at(2026, 12, 15, 8, 57, 13), endMillis: at(2026, 12, 15, 17, 2) },
    ])
  })

  test('the hours running on the open shift are counted exactly as main counts them', async () => {
    const { storage } = await clockedIn()
    const old = await openMainApp(storage)
    const store = await openNewApp(storage)
    const now = at(2026, 12, 15, 13, 30)
    expect(newHomeTotals(store, d(2026, 12, 15), now)).toEqual(mainHomeTotals(old, d(2026, 12, 15), now))
    expect(store.totalsBetween(d(2026, 12, 15), d(2026, 12, 16), now).hours).toBeGreaterThan(4.5)
  })
})

describe('a minimal blob (no settings, no overrides, no nextId)', () => {
  // The app itself always writes all four keys, so this one is written by hand.
  const shifts = [
    { id: 5, startMillis: at(2026, 7, 6, 9, 0), endMillis: at(2026, 7, 6, 17, 0) },
    { id: 6, startMillis: at(2026, 7, 7, 9, 0), endMillis: at(2026, 7, 7, 17, 0) },
    { id: 7, startMillis: at(2026, 7, 8, 9, 0), endMillis: null },
  ]
  const raw = JSON.stringify({ shifts })

  test('the shifts survive, everything else takes its default', async () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, raw)
    const old = await openMainApp(storage)
    const store = await openNewApp(storage)

    expect(allShifts(store)).toEqual(shifts)
    expect(allShifts(store)).toEqual(allShifts(old))
    expect(store.getOpenShift()).toEqual(shifts[2])
    expect(allOverrides(store).size).toBe(0)
    expect([store.baseRate(), store.satMult(), store.sunMult()]).toEqual([26.5, 1.25, 1.5])
    expect(store.cycleConfig()).toEqual(DEFAULT_CYCLE)
    expect(storage.getItem(BACKUP_KEY)).toBe(raw)
    expect(storage.corruptCopies()).toEqual([]) // nothing was wrong with it
  })

  test('a new shift gets an id no existing shift has', async () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, raw)
    const store = await openNewApp(storage)
    store.endShift(7, at(2026, 7, 8, 17, 0))
    const id = store.startShift(at(2026, 7, 9, 9, 0))

    // (main would hand out id 1 here — harmless — but with ids 1..3 already in
    // use it would hand out a duplicate, and clocking out would then end the
    // wrong record.)
    expect(id).toBe(8)
    store.endShift(id, at(2026, 7, 9, 17, 0))
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).shifts).toEqual([
      shifts[0],
      shifts[1],
      { ...shifts[2], endMillis: at(2026, 7, 8, 17, 0) },
      { id: 8, startMillis: at(2026, 7, 9, 9, 0), endMillis: at(2026, 7, 9, 17, 0) },
    ])
  })

  test('a stored counter that would collide with an existing shift is moved past it', async () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, JSON.stringify({ shifts, nextId: 6 }))
    const store = await openNewApp(storage)
    expect(store.startShift(at(2026, 7, 9, 9, 0))).toBe(8)
    expect(allShifts(store).map((s) => s.id)).toEqual([5, 6, 7, 8])
  })

  test('an empty object is simply an empty app', async () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, '{}')
    const store = await openNewApp(storage)
    expect(allShifts(store)).toEqual([])
    expect(store.startShift(at(2026, 7, 9, 9, 0))).toBe(1)
    expect(storage.corruptCopies()).toEqual([])
  })
})

describe('empty storage (a brand-new install)', () => {
  test('starts empty with defaults and writes no user data by itself', async () => {
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)

    expect(allShifts(store)).toEqual([])
    expect(store.getOpenShift()).toBeNull()
    expect(allOverrides(store).size).toBe(0)
    expect([store.baseRate(), store.satMult(), store.sunMult()]).toEqual([26.5, 1.25, 1.5])
    expect(store.cycleConfig()).toEqual(DEFAULT_CYCLE)
    expect(storage.getItem(STORAGE_KEY)).toBeNull()
    expect(storage.getItem(BACKUP_KEY)).toBeNull()
    expect(storage.corruptCopies()).toEqual([])
  })

  test('a blob this version wrote itself is never mistaken for one to snapshot', async () => {
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    store.startShift(at(2026, 12, 15, 9, 0))
    const reopened = await openNewApp(storage)
    expect(reopened.getOpenShift()).toEqual({ id: 1, startMillis: at(2026, 12, 15, 9, 0), endMillis: null })
    expect(storage.getItem(BACKUP_KEY)).toBeNull()
  })

  test('writes exactly what main writes for the same use', async () => {
    const use = (s: MainStore | NewStore) => {
      const id = s.startShift(at(2026, 12, 15, 9, 0))
      s.endShift(id, at(2026, 12, 15, 17, 0))
      s.insertShift(at(2026, 12, 16, 9, 0), at(2026, 12, 16, 12, 0))
      s.setDayOverride(d(2026, 12, 25), 2.5)
      s.saveSettings(30, 1.5, 2)
      s.startShift(at(2026, 12, 17, 9, 0))
    }
    const oldStorage = new MemoryStorage()
    use(await openMainApp(oldStorage))
    const newStorage = new MemoryStorage()
    use(await openNewApp(newStorage))
    expect(newStorage.getItem(STORAGE_KEY)).toBe(oldStorage.getItem(STORAGE_KEY))
  })
})

describe('a stored blob that cannot be read', () => {
  const unreadable = [
    ['cut off mid-write', '{"shifts":[{"id":1,"startMillis":1781000000000,"endMillis":17810'],
    ['not JSON at all', 'hello'],
    ['JSON null', 'null'],
    ['a JSON array', '[{"id":1,"startMillis":1,"endMillis":2}]'],
    ['a JSON number', '42'],
    ['a JSON string', '"shifts"'],
  ] as const

  test.each(unreadable)('%s: the raw text is kept under its own key, not destroyed', async (_name, raw) => {
    vi.spyOn(Date, 'now').mockReturnValue(1_797_000_000_000)
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, raw)

    const store = await openNewApp(storage) // must not throw
    expect(allShifts(store)).toEqual([])
    expect(store.cycleConfig()).toEqual(DEFAULT_CYCLE)

    // Kept before anything had a chance to overwrite it; the original is not touched by loading.
    expect(storage.getItem(`${CORRUPT_PREFIX}1797000000000`)).toBe(raw)
    expect(storage.getItem(STORAGE_KEY)).toBe(raw)
    // It is not what main wrote in any useful sense, so it does not take the snapshot slot.
    expect(storage.getItem(BACKUP_KEY)).toBeNull()

    // The app stays usable, and the first save overwrites only the main key.
    store.startShift(at(2026, 12, 15, 9, 0))
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).shifts).toHaveLength(1)
    expect(storage.corruptCopies()).toEqual([raw])
  })

  test('reloading over and over keeps one copy, not one per launch', async () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, 'hello')
    await openNewApp(storage)
    await openNewApp(storage)
    await openNewApp(storage)
    expect(storage.corruptCopies()).toEqual(['hello'])
  })

  test('two different unreadable blobs are both kept, even within the same millisecond', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_797_000_000_000)
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, 'first')
    await openNewApp(storage)
    storage.setItem(STORAGE_KEY, 'second')
    await openNewApp(storage)
    expect(storage.corruptCopies().sort()).toEqual(['first', 'second'])
  })

  test('main, for comparison, silently loses it on the next save', async () => {
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, 'hello')
    const old = await openMainApp(storage)
    old.startShift(at(2026, 12, 15, 9, 0))
    expect(storage.keys()).toEqual([STORAGE_KEY]) // the hazard this insurance is for
  })
})

describe('a readable blob with a part of the wrong shape', () => {
  test('what can be used is used, and the original is kept aside', async () => {
    const good = { id: 3, startMillis: at(2026, 7, 6, 9, 0), endMillis: at(2026, 7, 6, 17, 0) }
    const raw = JSON.stringify({
      shifts: [good, null, 7, 'x', [1]],
      nextId: 'four',
      overrides: [1, 2, 3],
      settings: 'fast',
    })
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, raw)
    const store = await openNewApp(storage)

    expect(allShifts(store)).toEqual([good])
    expect(allOverrides(store).size).toBe(0)
    expect([store.baseRate(), store.satMult(), store.sunMult()]).toEqual([26.5, 1.25, 1.5])
    expect(store.startShift(at(2026, 7, 7, 9, 0))).toBe(4)
    expect(storage.corruptCopies()).toEqual([raw])
  })

  // One part at a time: each kind of damage has to trigger the copy by itself.
  const fine = { id: 1, startMillis: at(2026, 7, 6, 9, 0), endMillis: at(2026, 7, 6, 17, 0) }
  test.each([
    ['one bad entry among the shifts', { shifts: [fine, null], nextId: 2, overrides: {}, settings: {} }],
    ['overrides', { shifts: [fine], nextId: 2, overrides: 'x', settings: {} }],
    ['settings', { shifts: [fine], nextId: 2, overrides: {}, settings: 5 }],
  ])('only %s damaged: the good shift is used and the original is kept aside', async (_name, blob) => {
    const raw = JSON.stringify(blob)
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, raw)
    const store = await openNewApp(storage)

    expect(allShifts(store)).toEqual([fine])
    expect(storage.corruptCopies()).toEqual([raw])
  })

  test('shifts that are not a list: nothing to use, but nothing destroyed', async () => {
    const raw = JSON.stringify({ shifts: { '0': { id: 1 } }, overrides: { '20600': 2 }, settings: { baseRate: 40 } })
    const storage = new MemoryStorage()
    storage.setItem(STORAGE_KEY, raw)
    const store = await openNewApp(storage)

    expect(allShifts(store)).toEqual([])
    expect(allOverrides(store)).toEqual(new Map([[20600, 2]]))
    expect(store.baseRate()).toBe(40)
    store.startShift(at(2026, 7, 7, 9, 0))
    expect(storage.corruptCopies()).toEqual([raw])
  })
})

describe('a blob whose settings.cycle is garbage', () => {
  // Anything JSON can express that is not a valid cycle. NaN and Infinity
  // cannot be written as JSON values, so they appear as what they turn into
  // (null) and as a number too big for a double (1e999 parses to Infinity).
  const garbage: [string, string][] = [
    ['null', 'null'],
    ['a string', '"every fortnight"'],
    ['a number', '14'],
    ['a boolean', 'true'],
    ['an array', '[{"kind":"weeks","weeks":2,"anchorEpochDay":20626}]'],
    ['an empty object', '{}'],
    ['an unknown kind', '{"kind":"fortnight","weeks":2,"anchorEpochDay":20626}'],
    ['kind of the wrong type', '{"kind":{"kind":"weeks"},"weeks":2,"anchorEpochDay":20626}'],
    ['weeks out of range', '{"kind":"weeks","weeks":5,"anchorEpochDay":20626}'],
    ['weeks zero', '{"kind":"weeks","weeks":0,"anchorEpochDay":20626}'],
    ['weeks negative', '{"kind":"weeks","weeks":-2,"anchorEpochDay":20626}'],
    ['weeks fractional', '{"kind":"weeks","weeks":1.5,"anchorEpochDay":20626}'],
    ['weeks as a string', '{"kind":"weeks","weeks":"2","anchorEpochDay":20626}'],
    ['weeks null (what NaN becomes)', '{"kind":"weeks","weeks":null,"anchorEpochDay":20626}'],
    ['weeks without an anchor', '{"kind":"weeks","weeks":2}'],
    ['anchor null (what NaN becomes)', '{"kind":"weeks","weeks":2,"anchorEpochDay":null}'],
    ['anchor as a string', '{"kind":"weeks","weeks":2,"anchorEpochDay":"2026-06-22"}'],
    ['anchor fractional', '{"kind":"weeks","weeks":2,"anchorEpochDay":20626.5}'],
    ['anchor negative', '{"kind":"weeks","weeks":2,"anchorEpochDay":-20626}'],
    ['anchor huge', '{"kind":"weeks","weeks":2,"anchorEpochDay":9007199254740993}'],
    ['anchor infinite', '{"kind":"weeks","weeks":2,"anchorEpochDay":1e999}'],
    ['anchor an object', '{"kind":"weeks","weeks":2,"anchorEpochDay":{}}'],
    ['month without a start day', '{"kind":"month"}'],
    ['month day 0', '{"kind":"month","startDay":0}'],
    ['month day 29', '{"kind":"month","startDay":29}'],
    ['month day 31', '{"kind":"month","startDay":31}'],
    ['month day negative', '{"kind":"month","startDay":-1}'],
    ['month day fractional', '{"kind":"month","startDay":1.5}'],
    ['month day as a string', '{"kind":"month","startDay":"15"}'],
    ['custom zero days', '{"kind":"custom","days":0,"anchorEpochDay":20626}'],
    ['custom negative days', '{"kind":"custom","days":-14,"anchorEpochDay":20626}'],
    ['custom 367 days', '{"kind":"custom","days":367,"anchorEpochDay":20626}'],
    ['custom huge days', '{"kind":"custom","days":1e308,"anchorEpochDay":20626}'],
    ['custom infinite days', '{"kind":"custom","days":1e999,"anchorEpochDay":20626}'],
    ['custom fractional days', '{"kind":"custom","days":10.5,"anchorEpochDay":20626}'],
    ['custom days as a string', '{"kind":"custom","days":"10","anchorEpochDay":20626}'],
    ['custom without an anchor', '{"kind":"custom","days":10}'],
    ['a deeply nested mess', '{"kind":"custom","days":{"a":[1,{"b":null}]},"anchorEpochDay":[20626]}'],
    ['a __proto__ key', '{"__proto__":{"kind":"month","startDay":15}}'],
  ]

  /** The blob main wrote, with `"cycle": <garbage>` spliced into its settings as raw text. */
  async function blobWithCycle(storage: MemoryStorage, cycleJson: string) {
    const mainRaw = await useMainAppForHalfAYear(storage)
    const raw = mainRaw.replace(/"sunMult":2\}\}$/, `"sunMult":2,"cycle":${cycleJson}}}`)
    expect(raw).not.toBe(mainRaw)
    storage.setItem(STORAGE_KEY, raw)
    return { mainRaw, raw }
  }

  test.each(garbage)('%s: loads, loses nothing, and behaves exactly as the default cycle', async (_name, cycleJson) => {
    const reference = new MemoryStorage()
    await useMainAppForHalfAYear(reference)
    const old = await openMainApp(reference)
    const expectedShifts = allShifts(old)
    const expectedOverrides = allOverrides(old)
    const expectedTotals = [d(2026, 5, 3), d(2026, 6, 22), d(2026, 7, 5), d(2026, 9, 1)].map((today) =>
      mainHomeTotals(old, today, FIXTURE_NOW),
    )

    const storage = new MemoryStorage()
    const { raw } = await blobWithCycle(storage, cycleJson)
    const store = await openNewApp(storage) // must not throw

    expect(store.cycleConfig()).toEqual(DEFAULT_CYCLE)
    expect(allShifts(store)).toEqual(expectedShifts)
    expect(allOverrides(store)).toEqual(expectedOverrides)
    expect([store.baseRate(), store.satMult(), store.sunMult()]).toEqual([32.5, 1.5, 2])
    expect(
      [d(2026, 5, 3), d(2026, 6, 22), d(2026, 7, 5), d(2026, 9, 1)].map((today) =>
        newHomeTotals(store, today, FIXTURE_NOW),
      ),
    ).toEqual(expectedTotals)
    expect(storage.getItem(STORAGE_KEY)).toBe(raw) // loading rewrote nothing

    // Saving afterwards keeps every record too.
    store.insertShift(at(2026, 12, 15, 9, 0), at(2026, 12, 15, 17, 0))
    const reopened = await openNewApp(storage)
    expect(allShifts(reopened)).toHaveLength(expectedShifts.length + 1)
    expect(allOverrides(reopened)).toEqual(expectedOverrides)
    expect(reopened.cycleConfig()).toEqual(DEFAULT_CYCLE)
  })

  test('a valid cycle can be saved over the garbage', async () => {
    const storage = new MemoryStorage()
    await blobWithCycle(storage, '{"kind":"weeks","weeks":99}')
    const store = await openNewApp(storage)
    expect(store.saveCycle({ kind: 'custom', days: 10, anchorEpochDay: d(2026, 12, 1) })).toBe(true)
    const reopened = await openNewApp(storage)
    expect(reopened.cycleConfig()).toEqual({ kind: 'custom', days: 10, anchorEpochDay: d(2026, 12, 1) })
  })
})

describe('the insurance never gets in the way of the data', () => {
  test('storage with no room for the extra keys: everything still loads and saves', async () => {
    const storage = new MemoryStorage()
    const raw = await useMainAppForHalfAYear(storage)
    const full = new NoRoomForExtrasStorage()
    full.setItem(STORAGE_KEY, raw)

    const store = await openNewApp(full)
    expect(JSON.stringify(JSON.parse(store.exportJson()))).toBe(raw)
    expect(full.keys()).toEqual([STORAGE_KEY])
    store.startShift(at(2026, 12, 15, 9, 0))
    expect(JSON.parse(full.getItem(STORAGE_KEY)!).shifts).toHaveLength(JSON.parse(raw).shifts.length + 1)
  })

  test('the snapshot is retried on a later launch if it could not be written the first time', async () => {
    const storage = new MemoryStorage()
    const raw = await useMainAppForHalfAYear(storage)
    const full = new NoRoomForExtrasStorage()
    full.setItem(STORAGE_KEY, raw)
    await openNewApp(full)
    expect(full.getItem(BACKUP_KEY)).toBeNull()

    // Room again on the next launch (same contents, ordinary storage).
    const roomy = new MemoryStorage()
    roomy.setItem(STORAGE_KEY, full.getItem(STORAGE_KEY)!)
    await openNewApp(roomy)
    expect(roomy.getItem(BACKUP_KEY)).toBe(raw)
  })

  test('an unreadable blob with no room to park it: loading still does not throw', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const full = new NoRoomForExtrasStorage()
    full.setItem(STORAGE_KEY, 'hello')
    const store = await openNewApp(full)
    expect(allShifts(store)).toEqual([])
    expect(full.getItem(STORAGE_KEY)).toBe('hello') // still there until the user changes something
    expect(warn).toHaveBeenCalled()
  })

  test('storage that refuses everything: the app still starts, empty', async () => {
    const store = await openNewApp(new BlockedStorage())
    expect(allShifts(store)).toEqual([])
    expect(store.getOpenShift()).toBeNull()
    expect(store.cycleConfig()).toEqual(DEFAULT_CYCLE)
  })
})

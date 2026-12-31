/**
 * Shared test plumbing for the store tests.
 *
 * store.ts creates its Store at import time from the global `localStorage`, so
 * a test installs an in-memory stand-in and then imports the module afresh —
 * which is exactly what a page load does. Loading the old store (mainStore.ts)
 * and the new one against the SAME storage object plays out an update, a
 * rollback, or an old cached copy of the app running next to a new one.
 */
import { vi } from 'vitest'

export const STORAGE_KEY = 'worktime.v1'
export const BACKUP_KEY = 'worktime.v1.backup-pre-cycle'
export const SEEN_KEY = 'worktime.v1.cycle-version-seen'
export const CORRUPT_PREFIX = 'worktime.v1.corrupt-'

/** In-memory stand-in for window.localStorage (the tests run in plain Node). */
export class MemoryStorage {
  protected readonly map = new Map<string, string>()

  get length(): number {
    return this.map.size
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.map.set(String(key), String(value))
  }
  removeItem(key: string): void {
    this.map.delete(key)
  }
  clear(): void {
    this.map.clear()
  }

  // --- test helpers (not part of the Storage API) ---
  keys(): string[] {
    return [...this.map.keys()]
  }
  /** Everything parked under the "could not read this" prefix. */
  corruptCopies(): string[] {
    return this.keys()
      .filter((k) => k.startsWith(CORRUPT_PREFIX))
      .map((k) => this.map.get(k)!)
  }
}

/** A storage that is "full": it can be read, and the main blob can be written, but nothing else. */
export class NoRoomForExtrasStorage extends MemoryStorage {
  override setItem(key: string, value: string): void {
    if (key !== STORAGE_KEY) throw new DOMException('quota exceeded', 'QuotaExceededError')
    super.setItem(key, value)
  }
}

/** A storage that refuses everything, as some privacy modes do. */
export class BlockedStorage extends MemoryStorage {
  override get length(): number {
    throw new DOMException('denied', 'SecurityError')
  }
  override key(): string | null {
    throw new DOMException('denied', 'SecurityError')
  }
  override getItem(): string | null {
    throw new DOMException('denied', 'SecurityError')
  }
  override setItem(): void {
    throw new DOMException('denied', 'SecurityError')
  }
}

export type NewStore = (typeof import('../store'))['store']
export type MainStore = (typeof import('./mainStore'))['store']

/** "Open the app" with the code on this branch. */
export async function openNewApp(storage: MemoryStorage): Promise<NewStore> {
  vi.stubGlobal('localStorage', storage)
  vi.resetModules()
  return (await import('../store')).store
}

/** "Open the app" with the code that is live on main today. */
export async function openMainApp(storage: MemoryStorage): Promise<MainStore> {
  vi.stubGlobal('localStorage', storage)
  vi.resetModules()
  return (await import('./mainStore')).store
}

/** Local wall-clock time as millis — the way the app itself makes timestamps. */
export const at = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0) =>
  new Date(y, mo - 1, d, h, mi, s, 0).getTime()

const ALL_TIME: [number, number] = [-Infinity, Infinity]

/** Every shift a store holds, through its own public API. */
export const allShifts = (store: NewStore | MainStore) => store.shiftsStartingBetween(...ALL_TIME)
/** Every day override a store holds, through its own public API. */
export const allOverrides = (store: NewStore | MainStore) => store.getOverridesBetween(...ALL_TIME)

/**
 * Uses main's Store the way a person would over about half a year — clocking
 * in and out, adding and fixing records by hand, marking public holidays,
 * changing the rates — and returns the blob that main's code wrote. Nothing in
 * it is typed out by hand: it is whatever the old app really stores.
 *
 * The days run from early April to late September 2026, so they sit on both
 * sides of the cycle anchor (2026-06-22).
 */
export async function useMainAppForHalfAYear(storage: MemoryStorage): Promise<string> {
  const old = await openMainApp(storage)
  old.saveSettings(31.75, 1.4, 2)

  // Small deterministic generator: the same "random" history on every run.
  let seed = 20260622
  const rnd = (n: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed % n
  }

  const first = new Date(2026, 3, 6) // Monday 2026-04-06
  for (let dayIndex = 0; dayIndex < 175; dayIndex++) {
    const day = new Date(first.getFullYear(), first.getMonth(), first.getDate() + dayIndex)
    const [y, mo, d] = [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    const roll = rnd(10)
    if (roll < 2) continue // a day off
    if (roll < 7) {
      // clocked in and out with the big button
      const id = old.startShift(at(y, mo, d, 8 + rnd(3), rnd(60), rnd(60)))
      old.endShift(id, at(y, mo, d, 16 + rnd(3), rnd(60), rnd(60)))
    } else if (roll < 9) {
      // a split day, typed in afterwards
      old.insertShift(at(y, mo, d, 7, rnd(60)), at(y, mo, d, 11, rnd(60)))
      old.insertShift(at(y, mo, d, 12, 30 + rnd(30)), at(y, mo, d, 17, rnd(60)))
    } else {
      // a night shift that ends on the next day
      old.insertShift(at(y, mo, d, 22, rnd(60)), at(y, mo, d + 1, 6, rnd(60)))
    }
  }

  // Public holidays and one day paid at a lower rate; one override set by mistake and removed.
  const epochDay = (y: number, mo: number, d: number) => Math.floor(Date.UTC(y, mo - 1, d) / 86_400_000)
  old.setDayOverride(epochDay(2026, 4, 25), 2.5)
  old.setDayOverride(epochDay(2026, 6, 8), 2.5)
  old.setDayOverride(epochDay(2026, 6, 27), 1)
  old.setDayOverride(epochDay(2026, 8, 3), 2.25)
  old.setDayOverride(epochDay(2026, 5, 1), 3)
  old.clearDayOverride(epochDay(2026, 5, 1))

  // A few corrections: two records deleted, one fixed.
  const shifts = allShifts(old)
  old.deleteShift(shifts[10].id)
  old.deleteShift(shifts[57].id)
  old.updateShift(shifts[80].id, shifts[80].startMillis + 15 * 60_000, shifts[80].endMillis)

  old.saveSettings(32.5, 1.5, 2)
  return storage.getItem(STORAGE_KEY)!
}

/** A moment after everything in the fixture, used as "now" wherever totals are compared. */
export const FIXTURE_NOW = at(2026, 12, 15, 12, 0)

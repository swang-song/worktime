// TEST FIXTURE — DO NOT EDIT, DO NOT IMPORT FROM APP CODE.
//
// The old Store.
// Verbatim copy of src/core/store.ts as it is on `main` at commit
// 0b64d3a212aee56f674a0afc5fc3fde88a55bed3
// (the version live at https://swang-song.github.io/worktime/ before pay-cycle
// settings existed). The only change is the import path below ('./pay' -> '../pay'),
// because this copy lives one folder deeper.
//
// The tests use it to (1) produce stored data exactly as the old app wrote it,
// and (2) check that data written by the new app still loads in the old one.
// ---------------------------------------------------------------------------
/**
 * Local persistence, replacing ShiftDb.kt (SQLite) + Prefs.kt (SharedPreferences).
 * All data lives in localStorage as one JSON blob — the dataset is tiny (a few
 * hundred shifts), so we keep it in memory and filter in JS. Method names mirror
 * ShiftDb so the view layer ports almost verbatim.
 *
 * Data NEVER leaves the device. Export/import below is a manual backup path,
 * since there is no cloud sync (and, on iOS, an uninstalled/cleared PWA loses it).
 */
import { PayCalculator, type Shift } from '../pay'

const STORAGE_KEY = 'worktime.v1'

export const DEFAULT_BASE_RATE = 26.5
export const DEFAULT_SAT_MULT = 1.25
export const DEFAULT_SUN_MULT = 1.5

interface Settings {
  baseRate: number
  satMult: number
  sunMult: number
}

interface Data {
  shifts: Shift[]
  nextId: number
  overrides: Record<number, number> // epochDay -> multiplier
  settings: Settings
}

function emptyData(): Data {
  return {
    shifts: [],
    nextId: 1,
    overrides: {},
    settings: { baseRate: DEFAULT_BASE_RATE, satMult: DEFAULT_SAT_MULT, sunMult: DEFAULT_SUN_MULT },
  }
}

class Store {
  private data: Data = this.load()

  private load(): Data {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return emptyData()
      const parsed = JSON.parse(raw) as Partial<Data>
      const base = emptyData()
      return {
        shifts: parsed.shifts ?? base.shifts,
        nextId: parsed.nextId ?? base.nextId,
        overrides: parsed.overrides ?? base.overrides,
        settings: { ...base.settings, ...parsed.settings },
      }
    } catch {
      return emptyData()
    }
  }

  private save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data))
  }

  // --- shifts ---------------------------------------------------------------

  /** The shift currently in progress, if any. */
  getOpenShift(): Shift | null {
    const open = this.data.shifts
      .filter((s) => s.endMillis === null)
      .sort((a, b) => b.startMillis - a.startMillis)
    return open[0] ?? null
  }

  startShift(nowMillis: number): number {
    const id = this.data.nextId++
    this.data.shifts.push({ id, startMillis: nowMillis, endMillis: null })
    this.save()
    return id
  }

  endShift(id: number, nowMillis: number) {
    const s = this.data.shifts.find((x) => x.id === id)
    if (s) s.endMillis = nowMillis
    this.save()
  }

  /** Shifts whose START time falls in [fromMillis, toMillisExclusive), ordered by start. */
  shiftsStartingBetween(fromMillis: number, toMillisExclusive: number): Shift[] {
    return this.data.shifts
      .filter((s) => s.startMillis >= fromMillis && s.startMillis < toMillisExclusive)
      .sort((a, b) => a.startMillis - b.startMillis)
  }

  insertShift(startMillis: number, endMillis: number): number {
    const id = this.data.nextId++
    this.data.shifts.push({ id, startMillis, endMillis })
    this.save()
    return id
  }

  updateShift(id: number, startMillis: number, endMillis: number | null) {
    const s = this.data.shifts.find((x) => x.id === id)
    if (s) {
      s.startMillis = startMillis
      s.endMillis = endMillis
    }
    this.save()
  }

  deleteShift(id: number) {
    this.data.shifts = this.data.shifts.filter((x) => x.id !== id)
    this.save()
  }

  // --- per-day multiplier overrides ----------------------------------------

  getOverridesBetween(fromEpochDay: number, toEpochDayExclusive: number): Map<number, number> {
    const map = new Map<number, number>()
    for (const [k, v] of Object.entries(this.data.overrides)) {
      const day = Number(k)
      if (day >= fromEpochDay && day < toEpochDayExclusive) map.set(day, v)
    }
    return map
  }

  setDayOverride(epochDay: number, multiplier: number) {
    this.data.overrides[epochDay] = multiplier
    this.save()
  }

  clearDayOverride(epochDay: number) {
    delete this.data.overrides[epochDay]
    this.save()
  }

  // --- settings (was Prefs) -------------------------------------------------

  baseRate(): number {
    return this.data.settings.baseRate
  }
  satMult(): number {
    return this.data.settings.satMult
  }
  sunMult(): number {
    return this.data.settings.sunMult
  }

  saveSettings(baseRate: number, satMult: number, sunMult: number) {
    this.data.settings = { baseRate, satMult, sunMult }
    this.save()
  }

  calculator(): PayCalculator {
    return new PayCalculator(this.baseRate(), this.satMult(), this.sunMult())
  }

  // --- backup ---------------------------------------------------------------

  exportJson(): string {
    return JSON.stringify(this.data, null, 2)
  }

  /** Replace all data from a previously exported blob. Throws on malformed input. */
  importJson(json: string) {
    const parsed = JSON.parse(json) as Partial<Data>
    if (!Array.isArray(parsed.shifts)) throw new Error('Not a valid Work Time backup')
    const base = emptyData()
    this.data = {
      shifts: parsed.shifts,
      nextId: parsed.nextId ?? Math.max(0, ...parsed.shifts.map((s) => s.id)) + 1,
      overrides: parsed.overrides ?? base.overrides,
      settings: { ...base.settings, ...parsed.settings },
    }
    this.save()
  }
}

export const store = new Store()

/**
 * Local persistence, replacing ShiftDb.kt (SQLite) + Prefs.kt (SharedPreferences).
 * All data lives in localStorage as one JSON blob — the dataset is tiny (a few
 * hundred shifts), so we keep it in memory and filter in JS. Method names mirror
 * ShiftDb so the view layer ports almost verbatim.
 *
 * Data NEVER leaves the device. Export/import below is a manual backup path,
 * since there is no cloud sync (and, on iOS, an uninstalled/cleared PWA loses it).
 *
 * The blob is shared with older copies of the app that may still be running
 * from a cached service worker, so its shape only ever grows: existing fields
 * keep their meaning, and the additions (settings.cycle, settings.glow) sit
 * where older versions carry them through their own saves.
 */
import { parseCycleConfig, sanitizeCycleConfig, type CycleConfig } from './cycle'
import { startOfDayMillis } from './dates'
import { PayCalculator, type Shift, type Totals } from './pay'

const STORAGE_KEY = 'worktime.v1'

// --- insurance keys ----------------------------------------------------------
// The app never reads these back. They exist so that records can be recovered
// by hand (or by a later version) if an update ever goes wrong.

/** The blob exactly as the last version without pay-cycle settings left it. Written once, never overwritten. */
const PRE_CYCLE_BACKUP_KEY = 'worktime.v1.backup-pre-cycle'
/** Set the first time a cycle-aware version runs here, so only an older version's blob is ever snapshotted. */
const CYCLE_VERSION_SEEN_KEY = 'worktime.v1.cycle-version-seen'
/** A blob that could not be read is copied to this prefix + a timestamp before anything can overwrite it. */
const CORRUPT_KEY_PREFIX = 'worktime.v1.corrupt-'

export const DEFAULT_BASE_RATE = 26.5
export const DEFAULT_SAT_MULT = 1.25
export const DEFAULT_SUN_MULT = 1.5

interface Settings {
  baseRate: number
  satMult: number
  sunMult: number
  /**
   * Pay-cycle setting (see cycle.ts). Absent means the default cycle; it is
   * only written once the user saves one. Typed `unknown` on purpose: whatever
   * is stored is kept exactly as it is and validated each time it is read
   * (cycleConfig()), so garbage here can never break loading, and a setting
   * written by a newer version survives a save made by this one.
   */
  cycle?: unknown
  /** The edge glow while working (views/glow.ts). Absent means on; only written once the user changes it. */
  glow?: unknown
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

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/**
 * The id the next new shift gets. Normally just the stored counter. If that is
 * missing or would collide with an existing shift (only possible with damaged
 * or hand-edited data), move past the highest id in use: ending "shift 3" must
 * never hit an older record that also happens to be number 3.
 */
function nextIdFor(stored: unknown, shifts: Shift[]): number {
  let maxId = 0
  for (const s of shifts) {
    if (Number.isSafeInteger(s.id) && s.id > maxId) maxId = s.id
  }
  if (Number.isSafeInteger(stored) && (stored as number) > maxId) return stored as number
  return maxId + 1
}

/**
 * Turn a stored string into usable data without ever throwing.
 *
 * Returns null when nothing can be made of it (not JSON, or not an object).
 * `damaged` is set when a part had the wrong shape and had to be left out, so
 * the caller can keep a copy of the original before anything overwrites it.
 *
 * For every blob the app has ever written this yields exactly what the
 * previous load() did; the extra checks only matter for data that would
 * previously have crashed the app or been silently wiped.
 */
function readBlob(raw: string): { data: Data; damaged: boolean } | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return null
    const base = emptyData()
    let damaged = false

    let shifts = base.shifts
    if (Array.isArray(parsed.shifts)) {
      // Individual records are kept exactly as stored; only entries that are
      // not objects at all (which every screen would choke on) are left out.
      shifts = parsed.shifts.filter(isRecord) as unknown as Shift[]
      if (shifts.length !== parsed.shifts.length) damaged = true
    } else if (parsed.shifts != null) {
      damaged = true
    }

    let overrides = base.overrides
    if (isRecord(parsed.overrides)) overrides = parsed.overrides as Record<number, number>
    else if (parsed.overrides != null) damaged = true

    // Unknown keys inside settings are carried along untouched (as before).
    let settings = base.settings
    if (isRecord(parsed.settings)) settings = { ...base.settings, ...parsed.settings }
    else if (parsed.settings != null) damaged = true

    return { data: { shifts, nextId: nextIdFor(parsed.nextId, shifts), overrides, settings }, damaged }
  } catch {
    return null
  }
}

/**
 * Park an unreadable blob under its own key so the next save cannot destroy
 * it. One copy per distinct blob: reloading ten times does not store it ten
 * times. Best effort — returns false (and never throws) if storage refuses.
 */
function keepCorruptCopy(raw: string): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key !== null && key.startsWith(CORRUPT_KEY_PREFIX) && localStorage.getItem(key) === raw) return true
    }
    let key = CORRUPT_KEY_PREFIX + Date.now()
    // Never overwrite an earlier copy, even if two land on the same millisecond.
    for (let n = 2; localStorage.getItem(key) !== null; n++) key = `${CORRUPT_KEY_PREFIX}${Date.now()}-${n}`
    localStorage.setItem(key, raw)
    return true
  } catch {
    console.warn('[worktime] could not keep a copy of unreadable data')
    return false
  }
}

/**
 * One-time snapshot for the update that introduced pay-cycle settings: the
 * first time this version runs, copy whatever the older version had stored,
 * byte for byte, to a backup key. Later runs do nothing, so the backup always
 * holds the pre-update state. [raw] is null when there is nothing readable to
 * snapshot (fresh install, or a corrupt blob that was parked instead).
 *
 * Insurance only: a failure here must never get in the way of loading.
 */
function snapshotBeforeCycleVersion(raw: string | null) {
  try {
    if (localStorage.getItem(CYCLE_VERSION_SEEN_KEY) !== null) return
    if (raw !== null && localStorage.getItem(PRE_CYCLE_BACKUP_KEY) === null) {
      localStorage.setItem(PRE_CYCLE_BACKUP_KEY, raw)
    }
    // Only reached once the backup is safely written (or was not needed);
    // if the write above threw, the next launch tries again.
    localStorage.setItem(CYCLE_VERSION_SEEN_KEY, new Date().toISOString())
  } catch {
    // Storage full or blocked. The main blob is untouched either way.
  }
}

class Store {
  private data: Data
  private readonly listeners = new Set<() => void>()

  constructor() {
    this.data = this.load()
  }

  /**
   * Must never throw and must never return empty data for a blob that holds
   * records: whatever this returns is what the next save() writes back.
   */
  private load(): Data {
    let raw: string | null
    try {
      raw = localStorage.getItem(STORAGE_KEY)
    } catch {
      return emptyData() // storage is blocked (some privacy modes): nothing to read
    }

    const read = raw ? readBlob(raw) : null
    if (raw && (read === null || read.damaged)) keepCorruptCopy(raw)
    snapshotBeforeCycleVersion(raw && read !== null ? raw : null)
    return read !== null ? read.data : emptyData()
  }

  private save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data))
    for (const listener of this.listeners) {
      // The data is already written. A misbehaving listener must not make the
      // caller believe the save failed.
      try {
        listener()
      } catch (e) {
        console.error(e)
      }
    }
  }

  /** Run [listener] after every change that was written to storage. Returns a function that stops it. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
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

  /** Saves the pay rates. Everything else in settings (the pay cycle, the glow) is kept. */
  saveSettings(baseRate: number, satMult: number, sunMult: number) {
    this.data.settings = { ...this.data.settings, baseRate, satMult, sunMult }
    this.save()
  }

  calculator(): PayCalculator {
    return new PayCalculator(this.baseRate(), this.satMult(), this.sunMult())
  }

  /**
   * Hours and earnings of the shifts that START on days
   * [fromEpochDay, toEpochDayExclusive) — one day, or a whole cycle.
   */
  totalsBetween(fromEpochDay: number, toEpochDayExclusive: number, nowMillis: number): Totals {
    const shifts = this.shiftsStartingBetween(startOfDayMillis(fromEpochDay), startOfDayMillis(toEpochDayExclusive))
    const overrides = this.getOverridesBetween(fromEpochDay, toEpochDayExclusive)
    return this.calculator().totals(shifts, nowMillis, overrides)
  }

  // --- pay cycle --------------------------------------------------------------

  /** The pay cycle in force: the saved one if it is valid, otherwise the original two-week cycle. */
  cycleConfig(): CycleConfig {
    return sanitizeCycleConfig(this.data.settings.cycle)
  }

  /**
   * Saves the pay cycle; the rates are kept. Refuses (returns false, stores
   * nothing) if [config] is not a valid cycle. Only the grouping changes —
   * shifts and day overrides are not touched.
   */
  saveCycle(config: CycleConfig): boolean {
    const clean = parseCycleConfig(config)
    if (clean === null) return false
    this.data.settings = { ...this.data.settings, cycle: clean }
    this.save()
    return true
  }

  // --- edge glow --------------------------------------------------------------

  /** Whether the edge may glow while working. On unless the user turned it off. */
  glowEnabled(): boolean {
    return this.data.settings.glow !== false
  }

  /** Turns the edge glow on or off. Everything else in settings is kept. */
  saveGlow(on: boolean) {
    this.data.settings = { ...this.data.settings, glow: on }
    this.save()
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

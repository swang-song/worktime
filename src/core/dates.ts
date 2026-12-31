/**
 * Local-timezone calendar-date helpers, replacing java.time LocalDate +
 * ZoneId.systemDefault() from the Android app. A "LocalDate" here is an
 * epoch-day integer (days since 1970-01-01, in the local calendar).
 *
 * Why not `ms / 86_400_000`? That gives the UTC day. We want the day the user
 * sees on their wall clock, so every conversion goes through local Y/M/D.
 */

/** Epoch day for a calendar date. `month` is 1-based. Zone-independent. */
export function ymdToEpochDay(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000)
}

/** Inverse of {@link ymdToEpochDay}. Returns 1-based month. */
export function epochDayToYmd(epochDay: number): { year: number; month: number; day: number } {
  const dt = new Date(epochDay * 86_400_000)
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() }
}

/** The local calendar day that a timestamp falls on, as an epoch day. */
export function epochDayOfMillis(ms: number): number {
  const dt = new Date(ms)
  return ymdToEpochDay(dt.getFullYear(), dt.getMonth() + 1, dt.getDate())
}

/** Local midnight (00:00) of an epoch day, in millis. */
export function startOfDayMillis(epochDay: number): number {
  const { year, month, day } = epochDayToYmd(epochDay)
  return new Date(year, month - 1, day, 0, 0, 0, 0).getTime()
}

/** Day of week for an epoch day: 0=Sunday, 6=Saturday (matches Date.getDay). */
export function dayOfWeek(epochDay: number): number {
  const { year, month, day } = epochDayToYmd(epochDay)
  return new Date(year, month - 1, day).getDay()
}

/** Today's epoch day in the local zone. */
export function todayEpochDay(): number {
  return epochDayOfMillis(Date.now())
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** "Jul 6" */
export function formatMonthDay(epochDay: number): string {
  const { month, day } = epochDayToYmd(epochDay)
  return `${MONTHS[month - 1]} ${day}`
}

/** "Wed Jul 15" */
export function formatDayHeader(epochDay: number): string {
  const { month, day } = epochDayToYmd(epochDay)
  return `${WEEKDAYS[dayOfWeek(epochDay)]} ${MONTHS[month - 1]} ${day}`
}

/** "Jul 6, 2026" — for places where the year is not obvious from context. */
export function formatMonthDayYear(epochDay: number): string {
  return `${formatMonthDay(epochDay)}, ${epochDayToYmd(epochDay).year}`
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Value for an <input type="date"> ("YYYY-MM-DD"). */
export function toDateInput(epochDay: number): string {
  const { year, month, day } = epochDayToYmd(epochDay)
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
}

/**
 * Parse an <input type="date"> value ("YYYY-MM-DD") to an epoch day. Returns
 * null for an empty field or anything that is not a real calendar date, so
 * callers can refuse to save instead of storing a NaN.
 */
export function fromDateInput(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!m) return null
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const epochDay = ymdToEpochDay(year, month, day)
  // Date.UTC silently rolls "Feb 31" over into March; reject anything that
  // does not survive the round trip.
  const back = epochDayToYmd(epochDay)
  if (back.year !== year || back.month !== month || back.day !== day) return null
  return epochDay
}

/** "HH:mm:ss" for a timestamp, in local zone. */
export function formatTime(ms: number): string {
  const d = new Date(ms)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

/** "Wed Jul 15, HH:mm:ss" for a timestamp, in local zone. */
export function formatDateTime(ms: number): string {
  return `${formatDayHeader(epochDayOfMillis(ms))}, ${formatTime(ms)}`
}

/** Value for an <input type="datetime-local"> ("YYYY-MM-DDTHH:mm:ss"), local zone. */
export function toDateTimeLocalInput(ms: number): string {
  const d = new Date(ms)
  return (
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` +
    `T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
  )
}

/** Parse an <input type="datetime-local"> value back to millis, local zone. */
export function fromDateTimeLocalInput(value: string): number {
  // value: "YYYY-MM-DDTHH:mm" or "...:ss"
  const [datePart, timePart = '00:00:00'] = value.split('T')
  const [y, mo, d] = datePart.split('-').map(Number)
  const [h, mi, s = 0] = timePart.split(':').map(Number)
  return new Date(y, mo - 1, d, h, mi, s, 0).getTime()
}

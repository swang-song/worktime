// TEST FIXTURE — DO NOT EDIT, DO NOT IMPORT FROM APP CODE.
//
// The old fixed two-week cycle maths.
// Verbatim copy of src/core/cycle.ts as it is on `main` at commit
// 0b64d3a212aee56f674a0afc5fc3fde88a55bed3
// (the version live at https://swang-song.github.io/worktime/ before pay-cycle
// settings existed). The only change is the import path below ('./dates' -> '../dates'),
// because this copy lives one folder deeper.
//
// The tests use it to (1) produce stored data exactly as the old app wrote it,
// and (2) check that data written by the new app still loads in the old one.
// ---------------------------------------------------------------------------
/**
 * Two-week pay cycles anchored at Monday 2026-06-22 (so 2026-06-22..2026-07-05
 * is one full cycle). Works for dates before the anchor too. Ported 1:1 from
 * CycleCalendar.kt. Epoch days in, epoch days out.
 */
import { ymdToEpochDay } from '../dates'

export const ANCHOR_EPOCH_DAY = ymdToEpochDay(2026, 6, 22)
export const CYCLE_DAYS = 14

/** First day (inclusive) of the cycle containing [epochDay]. */
export function cycleStart(epochDay: number): number {
  const days = epochDay - ANCHOR_EPOCH_DAY
  return ANCHOR_EPOCH_DAY + Math.floor(days / CYCLE_DAYS) * CYCLE_DAYS
}

/** Last day (inclusive) of the cycle containing [epochDay]. */
export function cycleEnd(epochDay: number): number {
  return cycleStart(epochDay) + CYCLE_DAYS - 1
}

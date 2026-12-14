/**
 * Planned (suunniteltu) vs actual (toteuma) shift times. PURE TypeScript.
 * A shift's `startIso` / `endIso` are what was worked (and paid);
 * `plannedStartIso` / `plannedEndIso` are the roster times, when logged.
 */
import type { CalendarEntry } from './types';

export interface PlannedVsActual {
  /** Minutes the actual start was later (+) or earlier (−) than planned. */
  startDeltaMinutes: number;
  /** Minutes the actual end was later (+) or earlier (−) than planned. */
  endDeltaMinutes: number;
  /** Actual minus planned length, in minutes (+ = overrun). */
  extraMinutes: number;
}

export function plannedVsActual(entry: CalendarEntry): PlannedVsActual | null {
  if (!entry.plannedStartIso || !entry.plannedEndIso || !entry.startIso || !entry.endIso) return null;
  const ps = Date.parse(entry.plannedStartIso);
  const pe = Date.parse(entry.plannedEndIso);
  const as = Date.parse(entry.startIso);
  const ae = Date.parse(entry.endIso);
  if ([ps, pe, as, ae].some(Number.isNaN)) return null;
  const startDeltaMinutes = Math.round((as - ps) / 60000);
  const endDeltaMinutes = Math.round((ae - pe) / 60000);
  return { startDeltaMinutes, endDeltaMinutes, extraMinutes: endDeltaMinutes - startDeltaMinutes };
}

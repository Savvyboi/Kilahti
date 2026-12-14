/**
 * Shift-work load monitor (ergonomia). PURE TypeScript. Guidance, not law.
 *
 * Finnish Institute of Occupational Health (TTL), "Summary of the key WOW
 * recommendations" (ttl.fi, checked 2026-12-14):
 * - Consecutive night shifts: preferably at most three.
 * - Avoid quick returns: 11 hours or less between shifts.
 * - At most 48 working hours a week (EU Working Time Directive).
 * A night shift is one with at least 3 hours between 23:00 and 06:00
 * (TTL's working-time load indicators).
 */
import { mondayOf, restGaps } from './compliance';
import type { CalendarEntry } from './types';

export type FatigueCode = 'QUICK_RETURN' | 'NIGHT_RUN' | 'LONG_WEEK';

export interface FatigueFinding {
  code: FatigueCode;
  /** Date of the later shift (QUICK_RETURN), the last night of the run (NIGHT_RUN), the week's Monday (LONG_WEEK). */
  date: string;
  /** QUICK_RETURN: rest in minutes. NIGHT_RUN: nights in a row. LONG_WEEK: worked minutes. */
  value: number;
}

export const QUICK_RETURN_MAX_MINUTES = 11 * 60;
export const MAX_CONSECUTIVE_NIGHTS = 3;
export const MAX_WEEK_MINUTES = 48 * 60;
const NIGHT_MIN_MINUTES = 3 * 60;

/** Minutes of [startIso, endIso) that fall between 23:00 and 06:00 local wall-clock time. */
export function nightMinutes(startIso: string, endIso: string): number {
  const offsetMs = (iso: string) => {
    const m = /([+-])(\d{2}):(\d{2})$/.exec(iso);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 60000 : 0;
  };
  // Work in local wall-clock ms (UTC + the offset written on each end).
  const s = Date.parse(startIso) + offsetMs(startIso);
  const e = Date.parse(endIso) + offsetMs(endIso);
  if (!(e > s)) return 0;
  let total = 0;
  const day = 86_400_000;
  for (let d = Math.floor(s / day) * day - day; d < e; d += day) {
    const from = Math.max(s, d + 23 * 3_600_000);
    const to = Math.min(e, d + day + 6 * 3_600_000);
    if (to > from) total += to - from;
  }
  return Math.round(total / 60000);
}

const isShift = (e: CalendarEntry) => e.type === 'WORK_SHIFT' && Boolean(e.startIso && e.endIso);

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Findings whose date is within [start, end]. Pass neighbouring shifts for context. */
export function checkFatigue(entries: CalendarEntry[], start: string, end: string): FatigueFinding[] {
  const shifts = entries.filter(isShift);
  const out: FatigueFinding[] = [];
  const inRange = (d: string) => d >= start && d <= end;

  for (const g of restGaps(shifts)) {
    if (g.minutes <= QUICK_RETURN_MAX_MINUTES && inRange(g.after.date)) out.push({ code: 'QUICK_RETURN', date: g.after.date, value: g.minutes });
  }

  const nightDates = [...new Set(shifts.filter((e) => nightMinutes(e.startIso!, e.endIso!) >= NIGHT_MIN_MINUTES).map((e) => e.date))].sort();
  let run = 0;
  for (let i = 0; i < nightDates.length; i++) {
    run = i > 0 && nightDates[i - 1] === addDays(nightDates[i], -1) ? run + 1 : 1;
    const lastOfRun = i === nightDates.length - 1 || nightDates[i + 1] !== addDays(nightDates[i], 1);
    if (lastOfRun && run > MAX_CONSECUTIVE_NIGHTS && inRange(nightDates[i])) out.push({ code: 'NIGHT_RUN', date: nightDates[i], value: run });
  }

  const byWeek = new Map<string, number>();
  for (const e of shifts) {
    const minutes = Math.round((Date.parse(e.endIso!) - Date.parse(e.startIso!)) / 60000) - (e.unpaidBreakMinutes ?? 0);
    const wk = mondayOf(e.date);
    byWeek.set(wk, (byWeek.get(wk) ?? 0) + Math.max(0, minutes));
  }
  for (const [wk, minutes] of [...byWeek].sort()) {
    if (minutes > MAX_WEEK_MINUTES && wk <= end && addDays(wk, 6) >= start) out.push({ code: 'LONG_WEEK', date: wk, value: minutes });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));
}

/**
 * Working Time Act (Työaikalaki 872/2019) checks for a set of shifts.
 * PURE TypeScript. Returns structured findings; the UI words them.
 *
 * - Daily rest (25 §): at least 11 h of rest between shifts, 9 h in jaksotyö.
 *   Checked as the gap between the end of one shift and the start of the next.
 * - Weekly rest (27 §): at least 35 h of uninterrupted rest once a week. A week
 *   (ISO, Mon–Sun, local time) with shifts is flagged when no rest of 35 h
 *   overlaps it. Days without logged shifts count as rest, so pass the shifts
 *   of the neighbouring weeks too. A missed weekly rest can give
 *   viikkolepokorvaus (28 §).
 * - Arkipyhäkorvaus: a public holiday on Mon–Fri (or Sat) in the range. Whether
 *   it is paid depends on the TES (`midweekHolidayCompensation`), so it is
 *   reported as something to check, not as a violation.
 */
import { getFinnishPublicHolidays } from './holidays';
import { isoWeekKey } from './overtime';
import { localMidnightMs } from './shiftSplitter';
import type { CalendarEntry, TesSchema, WorkingTimeModel } from './types';

export type ComplianceCode = 'DAILY_REST' | 'WEEKLY_REST' | 'MIDWEEK_HOLIDAY';

export interface ComplianceFinding {
  code: ComplianceCode;
  severity: 'violation' | 'info';
  /** Local date the finding is about (start of the later shift, the week's Monday, the holiday). */
  date: string;
  entryId?: string;
  /** DAILY_REST: rest in minutes. WEEKLY_REST: longest rest in the week in minutes. */
  restMinutes?: number;
  /** Minimum the law requires, in minutes. */
  requiredMinutes?: number;
  /** ISO week 'YYYY-Www' (WEEKLY_REST). */
  week?: string;
  /** Public holiday id, e.g. 'ascensionDay' (MIDWEEK_HOLIDAY). */
  holidayId?: string;
}

export interface ComplianceInput {
  entries: CalendarEntry[];
  model: WorkingTimeModel;
  /** Range the caller asks about (inclusive YYYY-MM-DD); entries outside it give context only. */
  start: string;
  end: string;
  tes?: TesSchema;
}

export const DAILY_REST_MINUTES = 11 * 60;
export const DAILY_REST_PERIOD_MINUTES = 9 * 60;
export const WEEKLY_REST_MINUTES = 35 * 60;

interface Span {
  id: string;
  date: string;
  start: number;
  end: number;
}

function spans(entries: CalendarEntry[]): Span[] {
  const out: Span[] = [];
  for (const e of entries) {
    if (e.type !== 'WORK_SHIFT' || !e.startIso || !e.endIso) continue;
    const start = Date.parse(e.startIso);
    const end = Date.parse(e.endIso);
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) continue;
    out.push({ id: e.id, date: e.date, start, end });
  }
  return out.sort((a, b) => a.start - b.start);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Monday (YYYY-MM-DD) of the ISO week of `date`. */
export function mondayOf(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
  return addDays(date, 1 - dow);
}

/** Rest gaps between consecutive shifts, in minutes, keyed by the later shift. */
export function restGaps(entries: CalendarEntry[]): Array<{ before: Span; after: Span; minutes: number }> {
  const s = spans(entries);
  const out: Array<{ before: Span; after: Span; minutes: number }> = [];
  for (let i = 1; i < s.length; i++) {
    const gap = Math.round((s[i].start - s[i - 1].end) / 60000);
    if (gap >= 0) out.push({ before: s[i - 1], after: s[i], minutes: gap });
  }
  return out;
}

export function checkCompliance(input: ComplianceInput): ComplianceFinding[] {
  const { entries, model, start, end, tes } = input;
  const findings: ComplianceFinding[] = [];
  const inRange = (d: string) => d >= start && d <= end;

  // ---- Daily rest ----------------------------------------------------------
  const requiredDaily = model === 'GENERAL' ? DAILY_REST_MINUTES : DAILY_REST_PERIOD_MINUTES;
  const gaps = restGaps(entries);
  for (const g of gaps) {
    if (g.minutes < requiredDaily && inRange(g.after.date)) {
      findings.push({ code: 'DAILY_REST', severity: 'violation', date: g.after.date, entryId: g.after.id, restMinutes: g.minutes, requiredMinutes: requiredDaily });
    }
  }

  // ---- Weekly rest -----------------------------------------------------------
  // Rest periods are the gaps between consecutive shifts; before the first and
  // after the last logged shift the rest is open-ended. A week is flagged when
  // every rest period that overlaps it is shorter than 35 h.
  const s = spans(entries);
  if (s.length > 0) {
    const rests: Array<[number, number]> = [[-Infinity, s[0].start]];
    for (let i = 1; i < s.length; i++) rests.push([s[i - 1].end, s[i].start]);
    rests.push([s[s.length - 1].end, Infinity]);
    for (let monday = mondayOf(start); monday <= end; monday = addDays(monday, 7)) {
      const weekStart = localMidnightMs(monday);
      const weekEnd = localMidnightMs(addDays(monday, 7));
      if (!s.some((x) => x.end > weekStart && x.start < weekEnd)) continue;
      let longest = 0;
      for (const [a, b] of rests) {
        if (b > weekStart && a < weekEnd && b > a) longest = Math.max(longest, b - a);
      }
      const minutes = Number.isFinite(longest) ? Math.round(longest / 60000) : Infinity;
      if (minutes < WEEKLY_REST_MINUTES) {
        findings.push({ code: 'WEEKLY_REST', severity: 'violation', date: monday, week: isoWeekKey(monday), restMinutes: minutes, requiredMinutes: WEEKLY_REST_MINUTES });
      }
    }
  }

  // ---- Midweek public holidays (arkipyhät) ----------------------------------------
  if (tes?.midweekHolidayCompensation !== false) {
    const years = new Set([Number(start.slice(0, 4)), Number(end.slice(0, 4))]);
    for (const y of years) {
      for (const h of getFinnishPublicHolidays(y)) {
        const dow = new Date(`${h.date}T00:00:00Z`).getUTCDay();
        if (dow === 0 || !inRange(h.date)) continue;
        findings.push({ code: 'MIDWEEK_HOLIDAY', severity: 'info', date: h.date, holidayId: h.id });
      }
    }
  }

  return findings.sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));
}

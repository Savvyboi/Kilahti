/**
 * Wall-clock helpers for the UI (Europe/Helsinki). Pure; no React.
 */
import { TZDate, tzOffset } from '@date-fns/tz';

export const TZ = 'Europe/Helsinki';
const HHMM = /^([01]?\d|2[0-3])[:.]?([0-5]\d)$/;

const pad = (n: number) => String(n).padStart(2, '0');

/** Normalise user input like "7", "730", "7.30", "07:30" to "HH:mm"; null if invalid. */
export function normalizeHhmm(input: string): string | null {
  const s = input.trim();
  if (/^\d{1,2}$/.test(s)) {
    const h = Number(s);
    return h <= 23 ? `${pad(h)}:00` : null;
  }
  const m = HHMM.exec(s);
  if (!m) return null;
  return `${pad(Number(m[1]))}:${m[2]}`;
}

/** ISO 8601 with the Helsinki offset for an instant. */
export function toHelsinkiIso(ms: number): string {
  const d = new TZDate(ms, TZ);
  const off = tzOffset(TZ, new Date(ms));
  const sign = off < 0 ? '-' : '+';
  const abs = Math.abs(off);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:00` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/** Instant (ms) of local `HH:mm` on local date `YYYY-MM-DD`. */
export function localInstant(date: string, hhmm: string): number {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new TZDate(y, mo - 1, d, h, mi, TZ).getTime();
}

/**
 * Build start/end ISO timestamps for a shift starting on `date`.
 * If end <= start the shift wraps past midnight into the next day.
 */
export function shiftIsoRange(date: string, start: string, end: string): { startIso: string; endIso: string } {
  const s = localInstant(date, start);
  let e = localInstant(date, end);
  if (e <= s) e = localInstant(addDays(date, 1), end);
  return { startIso: toHelsinkiIso(s), endIso: toHelsinkiIso(e) };
}

/** Local `HH:mm` of an ISO timestamp, in Helsinki time. */
export function isoToHhmm(iso: string): string {
  const d = new TZDate(Date.parse(iso), TZ);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Minutes from local midnight of `date` to the instant (may exceed 1440 for next-day ends). */
export function minutesFromDayStart(date: string, iso: string): number {
  return Math.round((Date.parse(iso) - localInstant(date, '00:00')) / 60000);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 1 (Mon) .. 7 (Sun) */
export function isoWeekday(date: string): number {
  const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
  return wd === 0 ? 7 : wd;
}

/** ISO week number. */
export function isoWeekNumber(date: string): number {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function startOfIsoWeek(date: string): string {
  return addDays(date, 1 - isoWeekday(date));
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Whole days from a to b (b - a). */
export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/**
 * The calendar grid for a month: full ISO weeks (Mon–Sun) covering the month.
 * Returns 4–6 weeks of 7 dates each.
 */
export function monthGrid(month: string): string[][] {
  const first = `${month}-01`;
  const last = `${month}-${pad(daysInMonth(month))}`;
  const weeks: string[][] = [];
  for (let start = startOfIsoWeek(first); start <= last; start = addDays(start, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
  }
  return weeks;
}

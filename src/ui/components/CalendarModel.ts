/**
 * Pure helpers for the Paneeli calendar (no React): entry pills, period
 * brackets, holiday lookup and keyboard navigation.
 */
import { getFinnishPublicHolidays } from '../../engine/holidays';
import type { CalendarEntry, CalendarEntryType } from '../../engine/types';
import type { DateRange } from '../lib/periods';
import { addDays, isoToHhmm, isoWeekday, minutesFromDayStart } from '../lib/time';

export type ShiftLetter = 'A' | 'I' | 'Y';
export type PillLetter = ShiftLetter | 'S' | 'V' | 'P' | '0';

export interface EntryPill {
  /** Classes from theme.css, e.g. "pill p-work". */
  cls: string;
  letter: PillLetter;
  type: CalendarEntryType;
  /** For work shifts: "07–15" / "07.30–15"; absent for absences. */
  time?: string;
}

const ABSENCE_PILL: Record<Exclude<CalendarEntryType, 'WORK_SHIFT'>, { cls: string; letter: PillLetter }> = {
  SICK_LEAVE: { cls: 'pill p-sick', letter: 'S' },
  ANNUAL_LEAVE: { cls: 'pill p-hol', letter: 'V' },
  PAID_ABSENCE: { cls: 'pill p-paid', letter: 'P' },
  UNPAID_LEAVE: { cls: 'pill p-unpaid', letter: '0' },
};

/** Shift letter by start hour: <12 morning (A), 12–<20 evening (I), else night (Y). */
export function shiftLetter(startHhmm: string): ShiftLetter {
  const h = Number(startHhmm.slice(0, 2));
  if (h < 12) return 'A';
  if (h < 20) return 'I';
  return 'Y';
}

/** "07:00" → "07", "07:30" → "07.30". */
export function shortTime(hhmm: string): string {
  const [h, m] = hhmm.split(':');
  return m === '00' ? h : `${h}.${m}`;
}

/** The calendar pill for one entry. A work shift without a start time gets letter A and no time. */
export function entryPill(entry: CalendarEntry): EntryPill {
  if (entry.type === 'WORK_SHIFT') {
    if (!entry.startIso) return { cls: 'pill p-work', letter: 'A', type: entry.type };
    const start = isoToHhmm(entry.startIso);
    const time = entry.endIso ? `${shortTime(start)}–${shortTime(isoToHhmm(entry.endIso))}` : shortTime(start);
    return { cls: 'pill p-work', letter: shiftLetter(start), type: entry.type, time };
  }
  return { ...ABSENCE_PILL[entry.type], type: entry.type };
}

/** Entries sorted for display: work shifts by start time first, then absences. */
export function sortEntries(entries: readonly CalendarEntry[]): CalendarEntry[] {
  return [...entries].sort((a, b) => {
    const aw = a.type === 'WORK_SHIFT' ? 0 : 1;
    const bw = b.type === 'WORK_SHIFT' ? 0 : 1;
    if (aw !== bw) return aw - bw;
    return (a.startIso ?? '').localeCompare(b.startIso ?? '');
  });
}

/**
 * If a work shift on the previous day runs past midnight into `date`, the local
 * end time ("06:00") on `date`; otherwise null.
 */
export function overnightSpill(date: string, previousDayEntries: readonly CalendarEntry[] | undefined): string | null {
  const prev = addDays(date, -1);
  let latest: string | null = null;
  let latestMin = 0;
  for (const e of previousDayEntries ?? []) {
    if (e.type !== 'WORK_SHIFT' || !e.endIso) continue;
    const min = minutesFromDayStart(prev, e.endIso);
    if (min > 1440 && min > latestMin) {
      latestMin = min;
      latest = isoToHhmm(e.endIso);
    }
  }
  return latest;
}

export interface WeekRowInfo {
  /** Class string for the row: "wrow", plus "per", "per-first", "per-last". */
  cls: string;
  inPeriod: boolean;
  isFirstPeriodRow: boolean;
}

/** Bracket classes for each grid week relative to the pay period. */
export function periodRows(weeks: readonly string[][], period: DateRange): WeekRowInfo[] {
  const overlaps = weeks.map((w) => w[0] <= period.end && w[6] >= period.start);
  const first = overlaps.indexOf(true);
  const last = overlaps.lastIndexOf(true);
  return weeks.map((_, i) => {
    const inPeriod = overlaps[i];
    let cls = 'wrow';
    if (inPeriod) cls += ' per';
    if (inPeriod && i === first) cls += ' per-first';
    if (inPeriod && i === last) cls += ' per-last';
    return { cls, inPeriod, isFirstPeriodRow: inPeriod && i === first };
  });
}

/** Public holidays (date → i18n name key) for every year the given dates touch. */
export function holidayMap(dates: readonly string[]): Map<string, string> {
  const years = new Set(dates.map((d) => Number(d.slice(0, 4))));
  const out = new Map<string, string>();
  for (const y of years) for (const h of getFinnishPublicHolidays(y)) out.set(h.date, h.nameKey);
  return out;
}

/**
 * The date a navigation key moves to, or null for other keys.
 * Arrows: ±1 day / ±1 week; Home/End: start/end of the ISO week;
 * PageUp/PageDown: same day of the previous/next month (clamped to its length).
 */
export function dateForKey(date: string, key: string): string | null {
  switch (key) {
    case 'ArrowLeft':
      return addDays(date, -1);
    case 'ArrowRight':
      return addDays(date, 1);
    case 'ArrowUp':
      return addDays(date, -7);
    case 'ArrowDown':
      return addDays(date, 7);
    case 'Home':
      return addDays(date, 1 - isoWeekday(date));
    case 'End':
      return addDays(date, 7 - isoWeekday(date));
    case 'PageUp':
      return shiftMonthClamped(date, -1);
    case 'PageDown':
      return shiftMonthClamped(date, 1);
    default:
      return null;
  }
}

function shiftMonthClamped(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const index = y * 12 + (m - 1) + delta;
  const ny = Math.floor(index / 12);
  const nm = (index % 12) + 1;
  const dim = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(ny).padStart(4, '0')}-${pad(nm)}-${pad(Math.min(d, dim))}`;
}

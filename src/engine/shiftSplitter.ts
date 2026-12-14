/**
 * Splits work shifts into per-local-day segments (Europe/Helsinki) and
 * allocates time-window bonuses (työaikalisät) to them.
 *
 * All durations are real elapsed minutes computed from absolute instants, so
 * DST transitions are handled correctly (a 22:00–06:00 night shift is 7 h on
 * the spring-forward night and 9 h on the fall-back night).
 *
 * Pure TypeScript: no React, no DOM.
 */
import { TZDate, tzOffset } from '@date-fns/tz';
import { isFinnishPublicHoliday } from './holidays';
import { dec, rateTimesMinutes, type Dec } from './money';
import { resolveRegionValue } from './regions';
import type { BonusAllocation, BonusRule, CalendarEntry, ShiftSegment } from './types';

export const HELSINKI_TZ = 'Europe/Helsinki';
const MINUTE_MS = 60_000;
const MAX_SHIFT_MINUTES = 24 * 60;

/** Why a shift could not be split. */
export type ShiftErrorCode = 'missingShiftTimes' | 'invalidShiftTimes' | 'shiftTooLong' | 'breakOutsideShift';

/** Error thrown by `splitShift`; `code` maps to a payslip warning. */
export class ShiftError extends Error {
  readonly code: ShiftErrorCode;
  constructor(code: ShiftErrorCode, message: string) {
    super(message);
    this.name = 'ShiftError';
    this.code = code;
  }
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function parseInstant(iso: string, label: string): number {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) throw new Error(`Invalid ${label} timestamp: "${iso}"`);
  return t;
}

function parseLocalDate(localDate: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  if (!m) throw new Error(`Invalid local date (expected YYYY-MM-DD): "${localDate}"`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Local date (YYYY-MM-DD, Europe/Helsinki) of an instant. */
function localDateOfMs(ms: number): string {
  const d = new TZDate(ms, HELSINKI_TZ);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Instant (ms) of a local wall-clock time on a local date in Europe/Helsinki. */
function localInstant(localDate: string, hours: number, minutes: number): number {
  const [y, mo, d] = parseLocalDate(localDate);
  return new TZDate(y, mo - 1, d, hours, minutes, HELSINKI_TZ).getTime();
}

/** Instant (ms) of local midnight (Europe/Helsinki) at the start of `localDate`. */
export function localMidnightMs(localDate: string): number {
  return localInstant(localDate, 0, 0);
}

/** Instant of local midnight starting the day after `localDate`. */
function nextLocalMidnight(localDate: string): number {
  return localInstant(localDate, 24, 0); // TZDate normalises 24:00 to next day 00:00
}

/** ISO string with the Helsinki UTC offset, e.g. 2026-03-29T00:00:00+02:00. */
function toHelsinkiIso(ms: number): string {
  const d = new TZDate(ms, HELSINKI_TZ);
  const off = tzOffset(HELSINKI_TZ, new Date(ms));
  const sign = off < 0 ? '-' : '+';
  const abs = Math.abs(off);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/** Local date (YYYY-MM-DD) in Europe/Helsinki of an ISO timestamp with offset. */
export function localDateOf(iso: string): string {
  return localDateOfMs(parseInstant(iso, 'ISO'));
}

/** ISO weekday 1 (Mon) .. 7 (Sun) of a YYYY-MM-DD date. */
export function isoWeekdayOf(localDate: string): number {
  const [y, m, d] = parseLocalDate(localDate);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

/**
 * Distributes `total` integer units across `weights` proportionally using the
 * largest-remainder method so the parts sum exactly to `total`.
 * Ties are resolved in favour of the earlier index.
 */
function apportion(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return weights.map(() => 0);
  const parts = weights.map((w) => Math.floor((total * w) / sum));
  const remainders = weights.map((w, i) => ({ i, r: total * w - parts[i] * sum }));
  let left = total - parts.reduce((a, b) => a + b, 0);
  remainders.sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of remainders) {
    if (left <= 0) break;
    parts[i] += 1;
    left -= 1;
  }
  return parts;
}

/**
 * The unpaid break as an absolute interval [start, end) in ms, for an explicit
 * `breakPlacement` (START / MIDDLE / END / AT). Null for AUTO or no break.
 * AT: the break starts at `breakStartTime` on the shift's start date, or on the
 * next day when that is before the shift start (night shifts).
 */
export function breakInterval(entry: CalendarEntry, start: number, end: number): [number, number] | null {
  const placement = entry.breakPlacement ?? 'AUTO';
  const minutes = Math.max(0, Math.round(entry.unpaidBreakMinutes ?? 0));
  if (placement === 'AUTO' || minutes === 0) return null;
  const len = minutes * MINUTE_MS;
  if (len > end - start) throw new ShiftError('breakOutsideShift', `Shift ${entry.id}: the break is longer than the shift`);
  if (placement === 'START') return [start, start + len];
  if (placement === 'END') return [end - len, end];
  if (placement === 'MIDDLE') {
    // Centre the break, rounded to whole minutes from the start.
    const offset = Math.floor((end - start - len) / 2 / MINUTE_MS) * MINUTE_MS;
    return [start + offset, start + offset + len];
  }
  if (!entry.breakStartTime) throw new ShiftError('breakOutsideShift', `Shift ${entry.id}: breakStartTime is required`);
  const [h, m] = parseHHmm(entry.breakStartTime);
  const startDate = localDateOfMs(start);
  let bs = localInstant(startDate, h, m);
  if (bs < start) bs = localInstant(startDate, h + 24, m);
  if (bs + len > end) throw new ShiftError('breakOutsideShift', `Shift ${entry.id}: the break is not inside the shift`);
  return [bs, bs + len];
}

/**
 * Splits a WORK_SHIFT at every local midnight (Europe/Helsinki).
 * Breaks: with `breakPlacement` AUTO (default), `unpaidBreakMinutes` is deducted
 * proportionally to each segment's gross length (largest remainder, so integer
 * minutes sum exactly) and a break longer than the shift is clamped to the shift
 * length. With an explicit placement the break is a real interval: each segment
 * loses the minutes of the break that fall inside it, and the segment carries the
 * break (`breakStartIso` / `breakEndIso`) so bonus windows skip it.
 */
export function splitShift(
  entry: CalendarEntry,
  isPublicHoliday: (localDate: string) => boolean = isFinnishPublicHoliday,
): ShiftSegment[] {
  if (!entry.startIso || !entry.endIso) {
    throw new ShiftError('missingShiftTimes', `Shift ${entry.id}: startIso and endIso are required`);
  }
  const start = Date.parse(entry.startIso);
  if (Number.isNaN(start)) throw new ShiftError('invalidShiftTimes', `Invalid start timestamp: "${entry.startIso}"`);
  const end = Date.parse(entry.endIso);
  if (Number.isNaN(end)) throw new ShiftError('invalidShiftTimes', `Invalid end timestamp: "${entry.endIso}"`);
  if (end <= start) {
    throw new ShiftError('invalidShiftTimes', `Shift ${entry.id}: end (${entry.endIso}) must be after start (${entry.startIso})`);
  }
  // The limit is 24 h of wall-clock time: on the autumn fall-back night a 24 h
  // wall-clock shift lasts 25 real hours.
  const dstShiftMs = (tzOffset(HELSINKI_TZ, new Date(end)) - tzOffset(HELSINKI_TZ, new Date(start))) * MINUTE_MS;
  if (end - start + dstShiftMs > MAX_SHIFT_MINUTES * MINUTE_MS) {
    throw new ShiftError('shiftTooLong', `Shift ${entry.id}: shift longer than 24 hours is not supported`);
  }

  const raw: Array<{ start: number; end: number; localDate: string; gross: number }> = [];
  let cursor = start;
  while (cursor < end) {
    const localDate = localDateOfMs(cursor);
    const segEnd = Math.min(end, nextLocalMidnight(localDate));
    raw.push({ start: cursor, end: segEnd, localDate, gross: Math.round((segEnd - cursor) / MINUTE_MS) });
    cursor = segEnd;
  }

  const brk = breakInterval(entry, start, end);
  if (brk) {
    return raw.map((s) => {
      const bs = Math.max(s.start, brk[0]);
      const be = Math.min(s.end, brk[1]);
      const inSeg = be > bs ? Math.round((be - bs) / MINUTE_MS) : 0;
      return {
        entryId: entry.id,
        startIso: toHelsinkiIso(s.start),
        endIso: toHelsinkiIso(s.end),
        localDate: s.localDate,
        isoWeekday: isoWeekdayOf(s.localDate),
        isPublicHoliday: isPublicHoliday(s.localDate),
        minutes: s.gross - inSeg,
        ...(inSeg > 0 ? { breakStartIso: toHelsinkiIso(bs), breakEndIso: toHelsinkiIso(be) } : {}),
      };
    });
  }

  const grossTotal = raw.reduce((a, s) => a + s.gross, 0);
  const breakMinutes = Math.min(Math.max(0, Math.round(entry.unpaidBreakMinutes ?? 0)), grossTotal);
  const breakShares = apportion(breakMinutes, raw.map((s) => s.gross));

  return raw.map((s, i) => ({
    entryId: entry.id,
    startIso: toHelsinkiIso(s.start),
    endIso: toHelsinkiIso(s.end),
    localDate: s.localDate,
    isoWeekday: isoWeekdayOf(s.localDate),
    isPublicHoliday: isPublicHoliday(s.localDate),
    minutes: s.gross - breakShares[i],
  }));
}

function parseHHmm(t: string): [number, number] {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) throw new Error(`Invalid time (expected HH:mm): "${t}"`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min !== 0)) throw new Error(`Invalid time: "${t}"`);
  return [h, min];
}

function toMinutesOfDay(t: string): number {
  const [h, m] = parseHHmm(t);
  return h * 60 + m;
}

/**
 * Local wall-clock windows of a rule on one local date, as [startMs, endMs).
 * Wrap-around windows (endTime <= startTime, e.g. 22:00–06:00) are treated as
 * two windows on the SAME local date: [00:00, end) and [start, 24:00). This
 * keeps eligibility decided per local date (the early-morning part is judged by
 * its own day's weekday/holiday status), which matches how Finnish TES rules
 * are normally written (night bonus "Mon–Sat 00–06").
 */
function ruleWindows(rule: BonusRule, localDate: string): Array<[number, number]> {
  const s = toMinutesOfDay(rule.startTime);
  const e = toMinutesOfDay(rule.endTime);
  const at = (mins: number) => localInstant(localDate, Math.floor(mins / 60), mins % 60);
  if (e > s) return [[at(s), at(e)]];
  const windows: Array<[number, number]> = [];
  if (e > 0) windows.push([at(0), at(e)]);
  windows.push([at(s), at(24 * 60)]);
  return windows;
}

function isEligible(rule: BonusRule, seg: ShiftSegment): boolean {
  if (rule.excludeOnPublicHoliday && seg.isPublicHoliday) return false;
  if (rule.daysOfWeek.includes(seg.isoWeekday)) return true;
  return rule.appliesOnPublicHoliday && seg.isPublicHoliday;
}

/**
 * For each segment and rule, computes the minutes of the segment inside the
 * rule's local window and the resulting bonus amount.
 *
 * Break handling: a break placed explicitly on the segment (`breakStartIso`) is
 * taken out of every window it overlaps. Otherwise the unpaid break is assumed to be taken outside the rule's
 * window where the shift allows it, as payroll normally does. So for each shift
 * and rule the bonus minutes are the window overlap, capped at the shift's net
 * (paid) minutes, shared by the rules with the same nameKey; the cap is used up
 * segment by segment in time order. Example:
 * 14–22 with a 30 min break still earns 4 h of an 18–24 evening bonus.
 * The rule value for `region` is found with `resolveRegionValue` (aliases and the
 * single-region fallback, as for the pay table); pass the TES's `regions` as
 * `tesRegions`. Rules still without a value are skipped. Zero-minute allocations
 * are omitted.
 */
export function allocateBonuses(
  segments: ShiftSegment[],
  rules: BonusRule[],
  region: string,
  baseHourlyRate: number | Dec,
  tesRegions?: readonly string[],
): BonusAllocation[] {
  const out: BonusAllocation[] = [];
  const byEntry = new Map<string, ShiftSegment[]>();
  for (const seg of segments) {
    const list = byEntry.get(seg.entryId) ?? [];
    list.push(seg);
    byEntry.set(seg.entryId, list);
  }
  for (const segs of byEntry.values()) {
    const timed = segs
      .map((seg) => {
        const start = parseInstant(seg.startIso, 'segment start');
        const end = parseInstant(seg.endIso, 'segment end');
        return { seg, start, end, gross: Math.round((end - start) / MINUTE_MS) };
      })
      .filter((x) => x.gross > 0)
      .sort((a, b) => a.start - b.start);
    const net = timed.reduce((a, x) => a + Math.max(0, x.seg.minutes), 0);
    if (net <= 0) continue;
    // The cap is shared by all rules with the same nameKey: a window split over two
    // rules (night 22–24 and 00–07) is still one bonus and cannot exceed paid time.
    const remainingByName = new Map<string, number>();

    for (const rule of rules) {
      const value = resolveRegionValue(rule.valueByRegion, region, tesRegions);
      if (value === undefined) continue;
      const ratePerHour = rule.type === 'FIXED_EUR' ? dec(value) : dec(value).times(baseHourlyRate);
      let remaining = remainingByName.get(rule.nameKey) ?? net;
      for (const { seg, start, end } of timed) {
        if (remaining <= 0) break;
        if (!isEligible(rule, seg)) continue;
        let overlapMs = 0;
        const bs = seg.breakStartIso ? parseInstant(seg.breakStartIso, 'break start') : 0;
        const be = seg.breakEndIso ? parseInstant(seg.breakEndIso, 'break end') : 0;
        for (const [ws, we] of ruleWindows(rule, seg.localDate)) {
          const a = Math.max(start, ws);
          const b = Math.min(end, we);
          if (b <= a) continue;
          overlapMs += b - a;
          // An explicitly placed break inside the window earns no bonus.
          const ob = Math.min(b, be) - Math.max(a, bs);
          if (ob > 0) overlapMs -= ob;
        }
        const minutes = Math.min(Math.round(overlapMs / MINUTE_MS), remaining);
        if (minutes <= 0) continue;
        remaining -= minutes;
        out.push({
          ruleId: rule.id,
          nameKey: rule.nameKey,
          entryId: seg.entryId,
          localDate: seg.localDate,
          minutes,
          amount: rateTimesMinutes(ratePerHour, minutes),
        });
      }
      remainingByName.set(rule.nameKey, remaining);
    }
  }
  return out;
}

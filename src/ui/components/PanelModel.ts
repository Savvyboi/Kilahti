/**
 * Pure helpers for the data panel (Päivä / Jakso / Tarkistus). No React.
 */
import { isFinnishPublicHoliday } from '../../engine/holidays';
import { resolveRegionValue } from '../../engine/regions';
import { isFlaggedRow } from '../model/compute';
import type {
  BonusRule,
  CalendarEntry,
  DeductionLine,
  EmployerPayslipLine,
  Payslip,
  PayslipLine,
  TesSchema,
  VerificationResult,
  VerificationRow,
} from '../../engine/types';
import type { UiLocale } from '../../store/useAppStore';
import { fmtHours, fmtMoney } from '../lib/format';
import { addDays, isoToHhmm, isoWeekday, minutesFromDayStart } from '../lib/time';

const DAY_MIN = 1440;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------------------------------------------------------------------------
// Basis text
// ---------------------------------------------------------------------------

export interface BasisUnits {
  /** Days, e.g. 'pv' / 'd'. */
  d: string;
  /** Months, e.g. 'kk' / 'mo'. */
  month: string;
}

/** "18,5" for 0.185 (percent number without the sign). */
export function fmtPercent(fraction: number, locale: UiLocale): string {
  return fmtHours(Math.round(fraction * 10000) / 100, locale);
}

/** "7,5 h × 13,45", "1 kk", "50 %" or '' when the line has no basis. */
export function lineBasis(line: PayslipLine, locale: UiLocale, units: BasisUnits): string {
  if (line.quantity !== undefined && line.unit) {
    const unit = line.unit === 'h' ? 'h' : line.unit === 'km' ? 'km' : line.unit === 'd' ? units.d : units.month;
    const q = `${fmtHours(line.quantity, locale)} ${unit}`;
    if (line.rate !== undefined && line.unit !== 'month') return `${q} × ${fmtMoney(line.rate, locale)}`;
    return q;
  }
  if (line.rate !== undefined && line.category === 'HOLIDAY_BONUS') return `${fmtPercent(line.rate, locale)} %`;
  return '';
}

/** "18,5 %" or '' when the deduction has no single rate. */
export function deductionBasis(d: DeductionLine, locale: UiLocale): string {
  return d.rate !== undefined ? `${fmtPercent(d.rate, locale)} %` : '';
}

// ---------------------------------------------------------------------------
// Bonus windows & day timeline
// ---------------------------------------------------------------------------

export type SwatchClass = 's-ilta' | 's-ilta2' | 's-yo' | 's-la' | 's-su';

/** Pattern swatch for a bonus rule, derived from its nameKey (then id). */
export function swatchFor(rule: Pick<BonusRule, 'id' | 'nameKey'>): SwatchClass {
  const pick = (k: string): SwatchClass | null => {
    if (k.includes('night') || k.includes('late')) return 's-yo';
    if (k === 'bonus.sunday' || k.includes('sundayrate') || k.includes('sunday-rate')) return 's-su';
    if (k.includes('saturday')) return 's-la';
    if (k.includes('evening')) return k.includes('sun') ? 's-ilta2' : 's-ilta';
    if (k.includes('sunday')) return 's-su';
    return null;
  };
  const byKey = pick(rule.nameKey.toLowerCase());
  if (byKey === 's-ilta') {
    // 'bonus.evening' with a Sunday-only id (e.g. 'evening-sun') gets the double pattern.
    return /sun/.test(rule.id.toLowerCase()) ? 's-ilta2' : 's-ilta';
  }
  return byKey ?? pick(rule.id.toLowerCase()) ?? 's-ilta';
}

export interface BonusWindow {
  cls: SwatchClass;
  /** i18n key of the bonus name. */
  labelKey: string;
  /** Minutes from local midnight, [start, end). */
  start: number;
  end: number;
}

function hhmmToMin(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function ruleApplies(rule: BonusRule, weekday: number, holiday: boolean): boolean {
  if (rule.excludeOnPublicHoliday && holiday) return false;
  if (rule.daysOfWeek.includes(weekday)) return true;
  return rule.appliesOnPublicHoliday && holiday;
}

/**
 * Bonus windows that apply on `date`, in local minutes. Wrapping windows
 * (22:00–06:00) become [00:00, end) and [start, 24:00) of the same date, as in
 * the engine (shiftSplitter.allocateBonuses). Sunday / public-holiday
 * compensation covers the whole day and comes first.
 */
export function bonusWindowsForDate(
  date: string,
  tes: Pick<TesSchema, 'bonusRules' | 'sundayMultiplier'> & Partial<Pick<TesSchema, 'regions'>> | undefined,
  opts: { region?: string; isHoliday?: (date: string) => boolean } = {},
): BonusWindow[] {
  if (!tes) return [];
  const holiday = (opts.isHoliday ?? isFinnishPublicHoliday)(date);
  const wd = isoWeekday(date);
  const out: BonusWindow[] = [];
  if ((wd === 7 || holiday) && tes.sundayMultiplier > 0) {
    out.push({ cls: 's-su', labelKey: 'bonus.sunday', start: 0, end: DAY_MIN });
  }
  for (const rule of tes.bonusRules) {
    if (opts.region !== undefined && resolveRegionValue(rule.valueByRegion, opts.region, tes.regions) === undefined) continue;
    if (!ruleApplies(rule, wd, holiday)) continue;
    const cls = swatchFor(rule);
    const s = hhmmToMin(rule.startTime);
    const e = hhmmToMin(rule.endTime);
    if (e > s) out.push({ cls, labelKey: rule.nameKey, start: s, end: e });
    else {
      if (e > 0) out.push({ cls, labelKey: rule.nameKey, start: 0, end: e });
      out.push({ cls, labelKey: rule.nameKey, start: s, end: DAY_MIN });
    }
  }
  return out;
}

/** Windows clipped to [from, to). */
export function clipWindows(windows: BonusWindow[], from: number, to: number): BonusWindow[] {
  const out: BonusWindow[] = [];
  for (const w of windows) {
    const start = Math.max(w.start, from);
    const end = Math.min(w.end, to);
    if (end > start) out.push({ ...w, start, end });
  }
  return out;
}

/** "18", "06", "24", "13:30". */
export function fmtClock(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const hh = String(h).padStart(2, '0');
  return m === 0 ? hh : `${hh}:${String(m).padStart(2, '0')}`;
}

export interface LegendItem {
  cls: SwatchClass;
  labelKey: string;
  /** "18–24" or "00–06, 23–24" */
  ranges: string;
}

/** One legend item per (swatch, label); adjacent windows are merged in the range text. */
export function legendFor(windows: BonusWindow[]): LegendItem[] {
  const map = new Map<string, { cls: SwatchClass; labelKey: string; parts: Array<[number, number]> }>();
  for (const w of windows) {
    const k = `${w.cls}|${w.labelKey}`;
    const item = map.get(k) ?? { cls: w.cls, labelKey: w.labelKey, parts: [] };
    if (!item.parts.some(([a, b]) => a === w.start && b === w.end)) item.parts.push([w.start, w.end]);
    map.set(k, item);
  }
  return [...map.values()].map((i) => ({
    cls: i.cls,
    labelKey: i.labelKey,
    ranges: i.parts
      .sort((a, b) => a[0] - b[0])
      .map(([a, b]) => `${fmtClock(a)}–${fmtClock(b)}`)
      .join(', '),
  }));
}

export interface TimelineBar {
  kind: 'main' | 'spill' | 'ghost';
  start: number;
  end: number;
  entryId: string;
  /** 'HH:mm' start / end of the whole shift. */
  from: string;
  to: string;
  /** main: the shift date; spill: the next date; ghost: the previous date. */
  date: string;
}

export interface DayTimelineModel {
  bars: TimelineBar[];
  segs: BonusWindow[];
  legend: LegendItem[];
}

/** % position on the 24 h track. */
export function pct(min: number): number {
  return Math.round((Math.max(0, Math.min(DAY_MIN, min)) / DAY_MIN) * 100000) / 1000;
}

const isTimedShift = (e: CalendarEntry) => e.type === 'WORK_SHIFT' && !!e.startIso && !!e.endIso;

/**
 * Bars and bonus segments for one day's 24 h track. A shift running past
 * midnight is drawn up to 24 and again as a dashed "spill" part from 00 (with
 * the next day's windows); a previous-day shift ending on this day is drawn as
 * a dashed "ghost". Without a shift the lane shows all of the day's windows.
 */
export function dayTimeline(
  date: string,
  entries: CalendarEntry[],
  tes: Pick<TesSchema, 'bonusRules' | 'sundayMultiplier'> & Partial<Pick<TesSchema, 'regions'>> | undefined,
  opts: { region?: string; isHoliday?: (date: string) => boolean } = {},
): DayTimelineModel {
  const prev = addDays(date, -1);
  const next = addDays(date, 1);
  const today = bonusWindowsForDate(date, tes, opts);
  const tomorrow = bonusWindowsForDate(next, tes, opts);
  const bars: TimelineBar[] = [];
  const segs: BonusWindow[] = [];
  const used: BonusWindow[] = [...today];

  for (const e of entries.filter((x) => x.date === prev && isTimedShift(x))) {
    const end = minutesFromDayStart(date, e.endIso!);
    if (end > 0) {
      bars.push({ kind: 'ghost', start: 0, end: Math.min(end, DAY_MIN), entryId: e.id, from: isoToHhmm(e.startIso!), to: isoToHhmm(e.endIso!), date: prev });
    }
  }
  const own = entries.filter((x) => x.date === date && isTimedShift(x));
  for (const e of own) {
    const s = Math.max(0, minutesFromDayStart(date, e.startIso!));
    const end = minutesFromDayStart(date, e.endIso!);
    const from = isoToHhmm(e.startIso!);
    const to = isoToHhmm(e.endIso!);
    bars.push({ kind: 'main', start: s, end: Math.min(end, DAY_MIN), entryId: e.id, from, to, date });
    segs.push(...clipWindows(today, s, Math.min(end, DAY_MIN)));
    if (end > DAY_MIN) {
      const spillEnd = Math.min(end - DAY_MIN, DAY_MIN);
      bars.push({ kind: 'spill', start: 0, end: spillEnd, entryId: e.id, from, to, date: next });
      const spillSegs = clipWindows(tomorrow, 0, spillEnd);
      segs.push(...spillSegs);
      for (const w of spillSegs) {
        const full = tomorrow.find((t) => t.cls === w.cls && t.labelKey === w.labelKey && t.start <= w.start && t.end >= w.end);
        if (full) used.push(full);
      }
    }
  }
  if (own.length === 0) segs.push(...today);
  return { bars, segs, legend: legendFor(used) };
}

// ---------------------------------------------------------------------------
// Check tab rows
// ---------------------------------------------------------------------------

export type CheckRowKind = 'line' | 'gross' | 'deduction' | 'net' | 'custom';

export interface CheckRow {
  key: string;
  kind: CheckRowKind;
  labelKey?: string;
  /** Employer-provided label (custom rows). */
  label?: string;
  calculated: number | null;
  employer: number | null;
  /** employer - calculated; null when there is nothing to compare. */
  difference: number | null;
  status: VerificationRow['status'] | null;
  flagged: boolean;
}

/** Employer amounts summed by key. */
export function employerAmounts(lines: EmployerPayslipLine[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lines) m.set(l.key, round2((m.get(l.key) ?? 0) + l.amount));
  return m;
}

/** Payslip lines summed by key, first-seen order. */
export function aggregateLines(lines: PayslipLine[]): Array<{ key: string; labelKey: string; amount: number }> {
  const m = new Map<string, { key: string; labelKey: string; amount: number }>();
  for (const l of lines) {
    const cur = m.get(l.key);
    if (cur) cur.amount = round2(cur.amount + l.amount);
    else m.set(l.key, { key: l.key, labelKey: l.labelKey, amount: l.amount });
  }
  return [...m.values()];
}

/**
 * Rows of the Tarkistus table: calculated lines, gross, deductions, net, then
 * employer-only lines. Differences / statuses come from `verification`.
 */
export function checkRows(
  payslip: Payslip,
  employer: EmployerPayslipLine[],
  verification: VerificationResult | null,
): CheckRow[] {
  const emp = employerAmounts(employer);
  const labels = new Map<string, string>();
  for (const l of employer) if (l.label && !labels.has(l.key)) labels.set(l.key, l.label);
  const vrows = new Map((verification?.rows ?? []).map((r) => [r.key, r]));
  const out: CheckRow[] = [];
  const push = (key: string, kind: CheckRowKind, calculated: number | null, labelKey?: string) => {
    const v = vrows.get(key);
    const employerAmount = emp.has(key) ? emp.get(key)! : null;
    out.push({
      key,
      kind,
      ...(labelKey ? { labelKey } : {}),
      ...(labels.has(key) ? { label: labels.get(key) } : {}),
      calculated,
      employer: employerAmount,
      difference: v ? v.difference : employerAmount !== null && calculated !== null ? round2(employerAmount - calculated) : null,
      status: v ? v.status : null,
      flagged: v ? isFlaggedRow(v, employer) : false,
    });
  };
  for (const l of aggregateLines(payslip.lines)) push(l.key, 'line', l.amount, l.labelKey);
  push('gross', 'gross', payslip.grossPay, 'payslip.gross');
  for (const d of payslip.deductions ?? []) push(d.key, 'deduction', d.amount, d.labelKey);
  if (payslip.netPay !== undefined || emp.has('net')) push('net', 'net', payslip.netPay ?? null, 'payslip.net');
  const seen = new Set(out.map((r) => r.key));
  for (const key of emp.keys()) if (!seen.has(key)) push(key, 'custom', null);
  return out;
}

/**
 * The employer's gross for the summary: their 'gross' line when given, else
 * the sum of their earnings lines, else null.
 */
export function employerGross(rows: CheckRow[]): number | null {
  const g = rows.find((r) => r.kind === 'gross');
  if (g && g.employer !== null) return g.employer;
  const parts = rows.filter((r) => (r.kind === 'line' || r.kind === 'custom') && r.employer !== null);
  if (parts.length === 0) return null;
  return round2(parts.reduce((s, r) => s + (r.employer ?? 0), 0));
}

/** Replace (or with `amount === null` remove) the employer line(s) for `key`, keeping its position. */
export function upsertEmployerLine(
  lines: EmployerPayslipLine[],
  key: string,
  amount: number | null,
  label?: string,
): EmployerPayslipLine[] {
  const idx = lines.findIndex((l) => l.key === key);
  const old = idx >= 0 ? lines[idx] : undefined;
  const rest = lines.filter((l) => l.key !== key);
  if (amount === null) return rest;
  const keepLabel = label ?? old?.label;
  const line: EmployerPayslipLine = { key, amount, ...(keepLabel !== undefined ? { label: keepLabel } : {}) };
  const at = idx >= 0 ? idx : rest.length;
  return [...rest.slice(0, at), line, ...rest.slice(at)];
}

/** Next free 'custom-<n>' key. */
export function nextCustomKey(lines: EmployerPayslipLine[]): string {
  let max = 0;
  for (const l of lines) {
    const m = /^custom-(\d+)$/.exec(l.key);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `custom-${max + 1}`;
}

/** The primary (first, by start time) entry of a day. */
export function primaryEntry(entries: CalendarEntry[], date: string): CalendarEntry | undefined {
  return entries
    .filter((e) => e.date === date)
    .sort((a, b) => (a.startIso ?? '').localeCompare(b.startIso ?? '') || a.id.localeCompare(b.id))[0];
}

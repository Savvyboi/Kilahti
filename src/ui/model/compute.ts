/**
 * Pure derivations from persisted data to what the Paneeli UI shows.
 * No React, no Dexie: easy to unit test.
 */
import { calculatePayslip } from '../../engine/calculator';
import { countablePay, type ConditionPayment } from '../../engine/employmentCondition';
import { calculateEmployerCost, type EmployerCost, type EmployerSettings } from '../../engine/employerCost';
import { verifyPayslip, isDiscrepancy } from '../../engine/verification';
import type {
  CalendarEntry,
  EmployerPayslipLine,
  Payslip,
  PayslipLine,
  TesSchema,
  UserProfile,
  VerificationResult,
  VerificationRow,
} from '../../engine/types';
import { paymentDateFor, periodFor, previousPeriod, type DateRange, type PayPeriodConfig } from '../lib/periods';
import { addDays } from '../lib/time';

/** Lines a MONTHLY employee earns for the whole month, not for a single day. */
const MONTHLY_ONLY_KEYS = new Set(['base', 'personalBonus', 'responsibilityBonus']);

export interface DayResult {
  date: string;
  entries: CalendarEntry[];
  /** The day's own calculation (no deductions, no cross-day overtime). */
  payslip: Payslip | null;
  /** Lines that belong to this day (monthly-salary lines removed). */
  lines: PayslipLine[];
  /** EUR earned for this day (sum of `lines`). */
  amount: number;
  /** Paid hours: worked + paid absence hours. */
  paidHours: number;
  workedMinutes: number;
}

export interface WeekTotal {
  /** Monday of the week */
  start: string;
  isoWeek: number;
  paidHours: number;
  amount: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function paidHoursOf(lines: PayslipLine[], workedMinutes: number): number {
  const absence = lines
    // A negative line is a deduction (a MONTHLY employee's unpaid sick time): not paid hours.
    .filter((l) => (l.category === 'SICK' || l.category === 'HOLIDAY' || l.category === 'PAID_ABSENCE') && l.unit === 'h' && l.amount > 0)
    .reduce((s, l) => s + (l.quantity ?? 0), 0);
  return round2(workedMinutes / 60 + absence);
}

/**
 * Per-day results for every date in [range.start, range.end] that has entries.
 * Each day is computed in isolation; overtime that only arises over a week or
 * period is shown in the period view, not on single days.
 */
export function computeDays(
  profile: UserProfile | null,
  tes: TesSchema | undefined,
  entries: CalendarEntry[],
  range: DateRange,
): Map<string, DayResult> {
  const byDate = new Map<string, CalendarEntry[]>();
  for (const e of entries) {
    if (e.date < range.start || e.date > range.end) continue;
    const list = byDate.get(e.date) ?? [];
    list.push(e);
    byDate.set(e.date, list);
  }
  const out = new Map<string, DayResult>();
  // A sick day's pay depends on its sick run (waiting day, full-pay days), so each
  // day also sees the earlier entries; they add nothing else to the day.
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  for (const [date, dayEntries] of byDate) {
    const hasSick = dayEntries.some((e) => e.type === 'SICK_LEAVE');
    const context = hasSick ? [...sorted.filter((e) => e.date < date), ...dayEntries] : dayEntries;
    let payslip: Payslip | null = null;
    if (profile) {
      try {
        payslip = calculatePayslip({
          profile,
          tes,
          entries: context,
          periodStart: date,
          periodEnd: date,
          options: { includeDeductions: false, periodAnchorDate: date, monthlySalaryLines: false, overtimeContext: false },
        });
      } catch (err) {
        console.error('[kilahti] day calculation failed', date, err);
      }
    }
    const isMonthly = payslip?.baseRate.unit === 'MONTHLY';
    const lines = (payslip?.lines ?? []).filter((l) => !(isMonthly && MONTHLY_ONLY_KEYS.has(l.key)));
    const amount = round2(lines.reduce((s, l) => s + l.amount, 0));
    const workedMinutes = payslip?.workedMinutes ?? 0;
    out.set(date, { date, entries: dayEntries, payslip, lines, amount, paidHours: paidHoursOf(lines, workedMinutes), workedMinutes });
  }
  return out;
}

/** Weekly totals for calendar rows (sum of day results). */
export function computeWeekTotals(weeks: string[][], days: Map<string, DayResult>, isoWeekOf: (d: string) => number): WeekTotal[] {
  return weeks.map((w) => {
    let paidHours = 0;
    let amount = 0;
    for (const d of w) {
      const r = days.get(d);
      if (!r) continue;
      paidHours += r.paidHours;
      amount += r.amount;
    }
    return { start: w[0], isoWeek: isoWeekOf(w[0]), paidHours: round2(paidHours), amount: round2(amount) };
  });
}

/**
 * Whether a verification row should be shown as a problem. A line the user has
 * not filled in yet (MISSING_ON_PAYSLIP with no employer amount) only counts once
 * they have entered the payslip's gross or net total, i.e. finished typing it in.
 * Otherwise every untouched row would light up while the payslip is half typed.
 */
export function isFlaggedRow(row: VerificationRow, employerLines: EmployerPayslipLine[]): boolean {
  if (!isDiscrepancy(row)) return false;
  if (row.employer !== null) return true;
  return employerLines.some((l) => l.key === 'gross' || l.key === 'net');
}

export interface PeriodResult {
  payslip: Payslip | null;
  paidHours: number;
  verification: VerificationResult | null;
  /**
   * Payslip line keys flagged as discrepancies (see `isFlaggedRow`).
   */
  flaggedKeys: Set<string>;
  /** Dates in the period whose own lines include a flagged key. */
  flaggedDates: Set<string>;
}

/**
 * `entries` may include shifts outside `period`: the engine uses them only to decide
 * weekly / jakso overtime for weeks and jaksot that end inside the period.
 */
export function computePeriod(
  profile: UserProfile | null,
  tes: TesSchema | undefined,
  entries: CalendarEntry[],
  period: DateRange,
  employerLines: EmployerPayslipLine[],
  days: Map<string, DayResult>,
  incomeEarnedBeforePeriod = 0,
  /** First day of any one jakso (jaksotyö period); defaults to the pay period start. */
  jaksoAnchor: string = period.start,
  /** Payday (maksupäivä); defaults to the period end. */
  paymentDate: string = period.end,
): PeriodResult {
  if (!profile) {
    return { payslip: null, paidHours: 0, verification: null, flaggedKeys: new Set(), flaggedDates: new Set() };
  }
  let payslip: Payslip | null = null;
  try {
    payslip = calculatePayslip({
      profile,
      tes,
      entries,
      periodStart: period.start,
      periodEnd: period.end,
      options: { includeDeductions: true, incomeEarnedBeforePeriod, periodAnchorDate: jaksoAnchor, paymentDate },
    });
  } catch (err) {
    console.error('[kilahti] period calculation failed', err);
  }
  const paidHours = payslip ? paidHoursOf(payslip.lines, payslip.workedMinutes) : 0;
  const verification = payslip && employerLines.length > 0 ? verifyPayslip(payslip, employerLines) : null;
  const flaggedKeys = new Set((verification?.rows ?? []).filter((r) => isFlaggedRow(r, employerLines)).map((r) => r.key));
  const flaggedDates = new Set<string>();
  if (flaggedKeys.size > 0) {
    for (let d = period.start; d <= period.end; d = addDays(d, 1)) {
      const r = days.get(d);
      if (r?.lines.some((l) => flaggedKeys.has(l.key))) flaggedDates.add(d);
    }
  }
  return { payslip, paidHours, verification, flaggedKeys, flaggedDates };
}

/** At most this many earlier pay periods are summed (a year of weekly periods). */
const MAX_EARLIER_PERIODS = 60;

/**
 * Gross pay of the earlier pay periods paid in the same calendar year as
 * `period` (by payday), for the tax card's annual income limit. `entries` must
 * cover those periods (and the weeks / jaksot before them for overtime).
 * Pay periods are summed back from the one before `period` until a payday falls
 * in an earlier year.
 */
export function incomeEarlierInPaymentYear(
  profile: UserProfile,
  tes: TesSchema | undefined,
  entries: CalendarEntry[],
  period: DateRange,
  config: PayPeriodConfig,
  jaksoAnchor: string = period.start,
): number {
  const year = paymentDateFor(period, config).slice(0, 4);
  let total = 0;
  let p = previousPeriod(period, config);
  for (let i = 0; i < MAX_EARLIER_PERIODS && paymentDateFor(p, config).slice(0, 4) === year; i++) {
    try {
      total += calculatePayslip({
        profile,
        tes,
        entries,
        periodStart: p.start,
        periodEnd: p.end,
        options: { includeDeductions: false, periodAnchorDate: jaksoAnchor },
      }).grossPay;
    } catch (err) {
      console.error('[kilahti] earlier period calculation failed', p, err);
    }
    p = previousPeriod(p, config);
  }
  return round2(total);
}

/** How many pay periods `paymentsForCondition` walks back at most (28 months of weekly periods). */
const MAX_CONDITION_PERIODS = 130;

/**
 * Countable pay (työssäoloehto) of every pay period whose payday falls in
 * [fromDate, toDate], computed from the logged shifts. `entries` must cover
 * those periods and the weeks before them.
 */
export function paymentsForCondition(
  profile: UserProfile,
  tes: TesSchema | undefined,
  entries: CalendarEntry[],
  config: PayPeriodConfig,
  fromDate: string,
  toDate: string,
  jaksoAnchor: string,
): ConditionPayment[] {
  const out: ConditionPayment[] = [];
  // Start with the period containing toDate and walk back while paydays are in range.
  let p = periodFor(toDate, config);
  while (paymentDateFor(p, config) > toDate) p = previousPeriod(p, config);
  for (let i = 0; i < MAX_CONDITION_PERIODS; i++) {
    const paymentDate = paymentDateFor(p, config);
    if (paymentDate < fromDate) break;
    const has = entries.some((e) => e.date >= p.start && e.date <= p.end);
    if (has) {
      try {
        const payslip = calculatePayslip({
          profile,
          tes,
          entries,
          periodStart: p.start,
          periodEnd: p.end,
          options: { includeDeductions: false, periodAnchorDate: jaksoAnchor, paymentDate },
        });
        out.push({ paymentDate, amount: countablePay(payslip) });
      } catch (err) {
        console.error('[kilahti] condition period calculation failed', p, err);
      }
    }
    p = previousPeriod(p, config);
  }
  return out.reverse();
}

// ---------------------------------------------------------------------------
// Employer mode
// ---------------------------------------------------------------------------

export interface PayrollRow {
  profile: UserProfile;
  payslip: Payslip | null;
  cost: EmployerCost | null;
}

/** One person's pay and employer cost for `period` (no deductions). */
export function personPayroll(
  profile: UserProfile,
  tes: TesSchema | undefined,
  entries: CalendarEntry[],
  period: DateRange,
  paymentDate: string,
  jaksoAnchor: string,
  settings: EmployerSettings,
): PayrollRow {
  try {
    const payslip = calculatePayslip({
      profile,
      tes,
      entries,
      periodStart: period.start,
      periodEnd: period.end,
      options: { includeDeductions: false, periodAnchorDate: jaksoAnchor, paymentDate },
    });
    const cost = calculateEmployerCost({ payslip, paymentDate, ageGroup: profile.ageGroup, birthDate: profile.birthDate, settings });
    return { profile, payslip, cost };
  } catch (err) {
    console.error('[kilahti] payroll calculation failed', profile.id, err);
    return { profile, payslip: null, cost: null };
  }
}

/**
 * What one extra shift would cost the employer for this person in `period`:
 * the employer cost with the shift minus without it, so overtime and Sunday
 * pay the shift triggers are included. Null when either calculation fails.
 */
export function marginalShiftCost(
  profile: UserProfile,
  tes: TesSchema | undefined,
  entries: CalendarEntry[],
  shift: CalendarEntry,
  period: DateRange,
  paymentDate: string,
  jaksoAnchor: string,
  settings: EmployerSettings,
): { extraGross: number; extraCost: number } | null {
  const before = personPayroll(profile, tes, entries, period, paymentDate, jaksoAnchor, settings);
  const after = personPayroll(profile, tes, [...entries, shift], period, paymentDate, jaksoAnchor, settings);
  if (!before.cost || !after.cost) return null;
  return { extraGross: round2(after.cost.gross - before.cost.gross), extraCost: round2(after.cost.total - before.cost.total) };
}

/**
 * Main orchestrator: CalendarEntry[] + UserProfile + TesSchema -> Payslip.
 * PURE TypeScript: no React, no browser APIs.
 *
 * Simplifications (documented so the UI can explain them):
 * - Entries are attributed to the pay period by `entry.date` (the day a shift starts).
 *   Bonus and Sunday windows still use the real local date of every minute, so a
 *   Saturday→Sunday night shift gets Sunday pay after midnight.
 * - Daily overtime is counted per shift start date (a night shift is one workday).
 * - Weekly overtime belongs to the pay period that contains the week's Sunday, and
 *   jaksotyö overtime to the pay period that contains the jakso's last day. Shifts in
 *   `entries` outside the pay period count towards those weeks/jaksot (pass them in
 *   to get correct totals when a week or jakso straddles the pay period boundary);
 *   they are never paid in this period.
 * - HOURLY: every worked minute is paid at base rate; overtime lines add only the premium.
 *   MONTHLY: the monthly salary covers regular hours and paid absences; overtime lines pay
 *   base + premium, and unpaid leave is deducted at the hourly rate.
 *   A MONTHLY salary is prorated to the pay period by calendar days (see
 *   `monthFraction`): a 2-week period pays 14/30 or 14/31 of a month.
 * - Sick leave: a sick run (one illness) is a series of sick days with nothing else
 *   logged between them and at most 4 days off in a row (see `sameSickRun`); sick
 *   days in `entries` before the period continue a run. TES full-pay days are calendar
 *   days from the onset of the run. Length of employment is taken at the onset.
 *   A relapse of the same illness after a working day is not linked to the earlier run.
 * - TES waiting day (employment shorter than `waitingDayIfEmploymentUnderMonths`):
 *   the first day of a sick run is unpaid; then the TES full-pay days apply.
 * - Where the TES gives no full-pay days for the length of employment (or, for
 *   employment under a month, has no sick-leave rules), the statutory minimum of
 *   Työsopimuslaki 2:11 applies: pay until the end of the 9th arkipäivä (Mon–Sat,
 *   public holidays excluded; eves not modelled) after the onset day, at 50 % when
 *   employment has lasted under a month; later days are unpaid.
 */
import { calculateDeductions } from './deductions';
import { hasTaxRates } from './taxRates';
import { isFinnishPublicHoliday } from './holidays';
import { D, dec, rateTimesMinutes, sumEur, toEur, type Dec } from './money';
import { calculateOvertime } from './overtime';
import { payTableChangeDates, resolveBaseRate } from './payTableResolver';
import { ageGroupOn } from './statutoryAge';
import { getTravelAllowances, type TravelAllowances } from './taxRates/travel';
import { resolveRegionValue } from './regions';
import { ShiftError, allocateBonuses, splitShift } from './shiftSplitter';
import type {
  CalendarEntry,
  OvertimeResult,
  OvertimeRules,
  Payslip,
  PayslipLine,
  PayslipLineCategory,
  ShiftSegment,
  TesSchema,
  UserProfile,
} from './types';

export interface CalculatePayslipInput {
  profile: UserProfile;
  tes: TesSchema | undefined;
  entries: CalendarEntry[];
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD inclusive
  options?: {
    /** Compute deductions (statutory + optional tax/union). Default true. */
    includeDeductions?: boolean;
    /** Income earned earlier this year, for the tax card income limit. */
    incomeEarnedBeforePeriod?: number;
    /** Estimate lomaraha (holiday bonus) on holiday pay. Default false. */
    estimateLomaraha?: boolean;
    /**
     * Keskituntiansio (KTA) for holiday/sick pay; defaults to `profile.ktaHourlyRate`,
     * then the base hourly rate.
     */
    averageHourlyEarnings?: number;
    /**
     * Payday (maksupäivä, YYYY-MM-DD). Statutory rates, the tax year and the age
     * limits follow the payment date, not the work date. Default: periodEnd.
     */
    paymentDate?: string;
    /** First day of any one jaksotyö period (jakso); defaults to periodStart. */
    periodAnchorDate?: string;
    /**
     * Emit the monthly salary lines (MONTHLY only). Default true. Per-day views turn
     * this off: a monthly salary is not earned by a single day.
     */
    monthlySalaryLines?: boolean;
    /**
     * Let shifts in `entries` outside the period count towards weekly / jakso overtime.
     * Default true. Per-day views turn this off and pass earlier entries only so that
     * a sick day knows its sick run.
     */
    overtimeContext?: boolean;
  };
}

type Warning = Payslip['warnings'][number];

const DEFAULT_OVERTIME: OvertimeRules = {
  dailyThresholdHours: 8,
  dailyFirstTierHours: 2,
  dailyFirstTierMultiplier: 0.5,
  dailySecondTierMultiplier: 1,
  weeklyThresholdHours: 40,
  weeklyMultiplier: 0.5,
};

function warn(code: string, entry?: CalendarEntry): Warning {
  return {
    code,
    messageKey: `warning.${code}`,
    ...(entry ? { entryId: entry.id, date: entry.date } : {}),
  };
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Arkipäivä: Mon–Sat that is not a public holiday. */
function isArkipaiva(date: string): boolean {
  return new Date(`${date}T00:00:00Z`).getUTCDay() !== 0 && !isFinnishPublicHoliday(date);
}

/** The n-th arkipäivä after `date` (exclusive). */
function nthArkipaivaAfter(date: string, n: number): string {
  let d = date;
  for (let count = 0; count < n; ) {
    d = addDays(d, 1);
    if (isArkipaiva(d)) count += 1;
  }
  return d;
}

/** Longest stretch of days without entries that still continues a sick run (a weekend plus a holiday). */
const SICK_RUN_MAX_GAP_DAYS = 4;

/**
 * Two sick days belong to the same sick run (one illness) when nothing else is logged
 * between them and the gap is at most SICK_RUN_MAX_GAP_DAYS days off: sick days are
 * logged on scheduled working days, so Mon–Fri, weekend, Mon–Fri is one illness.
 */
function sameSickRun(prev: string, date: string, otherEntryDates: string[]): boolean {
  if (date > addDays(prev, SICK_RUN_MAX_GAP_DAYS + 1)) return false;
  return !otherEntryDates.some((d) => d > prev && d < date);
}

function daysInMonthOf(date: string): number {
  const [y, m] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** True when [start, end] is exactly one calendar month. */
export function isFullCalendarMonth(start: string, end: string): boolean {
  return start.slice(8) === '01' && start.slice(0, 7) === end.slice(0, 7) && Number(end.slice(8)) === daysInMonthOf(end);
}

/**
 * Share of a monthly salary earned in [start, end] (inclusive), by calendar days
 * (kalenteripäiväsääntö): every month contributes coveredDays / daysInMonth. A full
 * calendar month is 1; the two halves of a month (1–15, 16–end) add up to 1; a
 * two-week period is 14/30 or 14/31 (split by month when it straddles two).
 */
export function monthFraction(start: string, end: string): Dec {
  let total = new D(0);
  let cursor = start;
  while (cursor <= end) {
    const dim = daysInMonthOf(cursor);
    const monthEnd = `${cursor.slice(0, 8)}${String(dim).padStart(2, '0')}`;
    const last = end < monthEnd ? end : monthEnd;
    const covered = Number(last.slice(8)) - Number(cursor.slice(8)) + 1;
    total = total.plus(new D(covered).div(dim));
    cursor = addDays(last, 1);
  }
  return total;
}

/** Whole months between two YYYY-MM-DD dates (floor). */
export function monthsBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  let months = (ty - fy) * 12 + (tm - fm);
  if (td < fd) months -= 1;
  return Math.max(0, months);
}

/** Paid minutes for an absence entry: explicit hours, else its scheduled shift length. */
function absenceMinutes(entry: CalendarEntry): number | null {
  if (entry.paidHoursOverride !== undefined) return Math.round(entry.paidHoursOverride * 60);
  if (entry.startIso && entry.endIso) {
    const ms = Date.parse(entry.endIso) - Date.parse(entry.startIso);
    if (Number.isFinite(ms) && ms > 0) {
      return Math.max(0, Math.round(ms / 60000) - (entry.unpaidBreakMinutes ?? 0));
    }
  }
  return null;
}

function hours(minutes: number): number {
  return dec(minutes).div(60).toDecimalPlaces(2).toNumber();
}

interface LineInput {
  key: string;
  labelKey: string;
  category: PayslipLineCategory;
  minutes?: number;
  rate?: number | Dec;
  amount: number;
}

function line({ key, labelKey, category, minutes, rate, amount }: LineInput): PayslipLine {
  return {
    key,
    labelKey,
    category,
    ...(minutes !== undefined ? { quantity: hours(minutes), unit: 'h' as const } : {}),
    ...(rate !== undefined ? { rate: toEur(rate) } : {}),
    amount,
  };
}

function overlaps(a: CalendarEntry, b: CalendarEntry): boolean {
  return Date.parse(a.startIso!) < Date.parse(b.endIso!) && Date.parse(b.startIso!) < Date.parse(a.endIso!);
}

/** Sunday (YYYY-MM-DD) ending the ISO week 'YYYY-Www'. */
function sundayOfIsoWeek(key: string): string {
  const [y, w] = key.split('-W').map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const monday = new Date(jan4.getTime() - ((jan4.getUTCDay() || 7) - 1) * 86_400_000);
  return addDays(monday.toISOString().slice(0, 10), (w - 1) * 7 + 6);
}

/**
 * Keeps the overtime that belongs to this pay period: daily OT of shifts dated in the
 * period, weekly OT of weeks whose Sunday is in the period, and jakso OT of jaksot whose
 * last day is in the period.
 */
function overtimeForPeriod(ot: OvertimeResult, periodStart: string, periodEnd: string, jaksoDays: number): OvertimeResult {
  const inPeriod = (d: string) => d >= periodStart && d <= periodEnd;
  const details = ot.details.filter((d) =>
    d.kind === 'DAILY'
      ? inPeriod(d.key)
      : d.kind === 'WEEKLY'
        ? inPeriod(sundayOfIsoWeek(d.key))
        : inPeriod(addDays(d.key, jaksoDays - 1)),
  );
  return {
    tier50Minutes: details.reduce((a, d) => a + d.tier50Minutes, 0),
    tier100Minutes: details.reduce((a, d) => a + d.tier100Minutes, 0),
    details,
  };
}

/** Planned-absence hours per weekday that lower a jakso threshold (keskeytynyt jakso). */
function plannedAbsenceHours(tes: TesSchema | undefined): number {
  return tes?.overtime.periodPlannedAbsenceHoursPerWeekday ?? (tes ? tes.standardWeeklyHours / 5 : 8);
}

/**
 * Keskeytynyt jakso: minutes each absence takes off its jakso's overtime threshold.
 * An UNPLANNED absence (default for sick leave) counts its rostered hours as if
 * worked; a PLANNED absence (default for other absences, e.g. annual leave known
 * when the roster was made) lowers the threshold by the TES's hours per absent
 * weekday (Mon–Fri, not a public holiday), and by nothing on other days.
 */
export function jaksoThresholdReductions(entries: CalendarEntry[], tes: TesSchema | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  const perWeekday = Math.round(plannedAbsenceHours(tes) * 60);
  for (const e of entries) {
    if (e.type === 'WORK_SHIFT') continue;
    const planning = e.absencePlanning ?? (e.type === 'SICK_LEAVE' ? 'UNPLANNED' : 'PLANNED');
    let minutes: number;
    if (planning === 'UNPLANNED') minutes = absenceMinutes(e) ?? 0;
    else {
      const dow = new Date(`${e.date}T00:00:00Z`).getUTCDay();
      minutes = dow >= 1 && dow <= 5 && !isFinnishPublicHoliday(e.date) ? perWeekday : 0;
    }
    if (minutes > 0) out[e.date] = (out[e.date] ?? 0) + minutes;
  }
  return out;
}

/** Merge lines with the same key (pay table slices of one period). */
function mergeLines(parts: PayslipLine[][]): PayslipLine[] {
  const out: PayslipLine[] = [];
  for (const lines of parts) {
    for (const l of lines) {
      const cur = out.find((x) => x.key === l.key);
      if (!cur) {
        out.push({ ...l });
        continue;
      }
      cur.amount = sumEur([cur.amount, l.amount]);
      if (cur.quantity !== undefined && l.quantity !== undefined) cur.quantity = dec(cur.quantity).plus(l.quantity).toDecimalPlaces(4).toNumber();
      if (cur.rate !== l.rate) delete cur.rate;
    }
  }
  return out;
}

export function calculatePayslip(input: CalculatePayslipInput): Payslip {
  const { tes, periodStart, periodEnd, options = {} } = input;
  if (periodEnd < periodStart) throw new Error(`periodEnd ${periodEnd} is before periodStart ${periodStart}`);

  // A pay rise inside the period: each part is priced with its own pay table.
  const changes = payTableChangeDates(tes, periodStart, periodEnd);
  if (changes.length === 0) return withDeductions(input, calculateGross(input));
  const bounds = [periodStart, ...changes];
  const parts = bounds.map((start, i) =>
    calculateGross({
      ...input,
      periodStart: start,
      periodEnd: i + 1 < bounds.length ? addDays(bounds[i + 1], -1) : periodEnd,
      options: { ...options, periodAnchorDate: options.periodAnchorDate ?? periodStart },
    }),
  );
  const lines = mergeLines(parts.map((p) => p.lines));
  const warnings: Warning[] = [];
  for (const w of parts.flatMap((p) => p.warnings)) {
    if (!warnings.some((x) => x.code === w.code && x.entryId === w.entryId && x.date === w.date)) warnings.push(w);
  }
  // The parts of a whole month are prorated, the month itself is not.
  if (isFullCalendarMonth(periodStart, periodEnd)) {
    const i = warnings.findIndex((w) => w.code === 'monthlySalaryProrated');
    if (i >= 0) warnings.splice(i, 1);
  }
  const merged: Payslip = {
    periodStart,
    periodEnd,
    baseRate: parts[parts.length - 1].baseRate,
    lines,
    grossPay: sumEur(lines.map((l) => l.amount)),
    workedMinutes: parts.reduce((a, p) => a + p.workedMinutes, 0),
    warnings: [...warnings, warn('payTableChanged')],
  };
  const reimbursements = mergeLines(parts.map((p) => p.reimbursements ?? []));
  const benefits = mergeLines(parts.map((p) => p.benefits ?? []));
  if (reimbursements.length > 0) merged.reimbursements = reimbursements;
  if (benefits.length > 0) merged.benefits = benefits;
  return withDeductions(input, merged);
}

function withDeductions(input: CalculatePayslipInput, payslip: Payslip): Payslip {
  const { profile, periodStart, periodEnd, options = {} } = input;
  if (options.includeDeductions === false) return payslip;
  const { warnings } = payslip;
  // Withholding and contributions follow the payment date (maksupäivä).
  const paymentDate = options.paymentDate ?? periodEnd;
  const year = Number(paymentDate.slice(0, 4));
  if (!hasTaxRates(year)) warnings.push(warn('taxRatesFallback'));
  let ageGroup = profile.ageGroup;
  if (profile.birthDate) {
    try {
      ageGroup = ageGroupOn(profile.birthDate, paymentDate);
    } catch {
      warnings.push(warn('invalidBirthDate'));
    }
  }
  const benefitTotal = sumEur((payslip.benefits ?? []).map((l) => l.amount));
  const reimbursementTotal = sumEur((payslip.reimbursements ?? []).map((l) => l.amount));
  const taxable = sumEur([payslip.grossPay, benefitTotal]);
  if (benefitTotal !== 0) payslip.taxableGross = taxable;
  const d = calculateDeductions({
    grossPay: taxable,
    unionFeeBase: payslip.grossPay,
    profile: { ...profile, ageGroup },
    year,
    incomeEarnedBeforePeriod: options.incomeEarnedBeforePeriod,
    fullMonthPeriod: isFullCalendarMonth(periodStart, periodEnd),
  });
  payslip.deductions = d.lines;
  payslip.totalDeductions = d.total;
  // Benefits are taxed but not paid in cash; reimbursements are paid tax-free.
  if (d.netPay !== null) payslip.netPay = sumEur([payslip.grossPay, -d.total, reimbursementTotal]);
  else warnings.push(warn('noTaxCard'));
  return payslip;
}

/** The payslip without deductions, priced with the pay table of periodStart. */
function calculateGross(input: CalculatePayslipInput): Payslip {
  const { profile, tes, periodStart, periodEnd, options = {} } = input;
  const warnings: Warning[] = [];
  if (tes && (periodStart < tes.validFrom || periodEnd > tes.validTo)) {
    const covered = (d: string) => (d >= tes.validFrom && d <= tes.validTo) || tes.payTables?.some((s) => d >= s.validFrom && d <= s.validTo);
    if (!covered(periodStart) || !covered(periodEnd)) warnings.push(warn('tesNotValid'));
  }
  const baseRate = resolveBaseRate(profile, tes, periodStart);
  const isMonthly = baseRate.unit === 'MONTHLY';
  const hourly = dec(baseRate.hourlyRate);
  const kta = options.averageHourlyEarnings ?? profile.ktaHourlyRate;
  const avgHourly = dec(kta ?? baseRate.hourlyRate);
  const personal = dec(profile.personalBonusEur ?? 0);
  const responsibility = dec(profile.responsibilityBonusEur ?? 0);
  const baseOnly = dec(baseRate.effectiveRate).minus(personal).minus(responsibility);
  const region = profile.region;
  const lines: PayslipLine[] = [];

  const entries = input.entries
    .filter((e) => e.date >= periodStart && e.date <= periodEnd)
    .sort((a, b) => (a.date === b.date ? (a.startIso ?? '').localeCompare(b.startIso ?? '') : a.date.localeCompare(b.date)));

  // ---- Work shifts --------------------------------------------------------
  const shifts = entries.filter((e) => e.type === 'WORK_SHIFT');
  const segments: ShiftSegment[] = [];
  const minutesByShiftDate: Record<string, number> = {};
  const validShifts: CalendarEntry[] = [];
  for (const entry of shifts) {
    if (!entry.startIso || !entry.endIso) {
      warnings.push(warn('missingShiftTimes', entry));
      continue;
    }
    let segs: ShiftSegment[];
    try {
      segs = splitShift(entry);
    } catch (err) {
      warnings.push(warn(err instanceof ShiftError ? err.code : 'invalidShiftTimes', entry));
      continue;
    }
    validShifts.push(entry);
    segments.push(...segs);
    const total = segs.reduce((s, x) => s + x.minutes, 0);
    minutesByShiftDate[entry.date] = (minutesByShiftDate[entry.date] ?? 0) + total;
  }
  for (let i = 0; i < validShifts.length; i++) {
    for (let j = i + 1; j < validShifts.length; j++) {
      if (overlaps(validShifts[i], validShifts[j])) warnings.push(warn('overlappingShifts', validShifts[j]));
    }
  }
  const workedMinutes = segments.reduce((s, x) => s + x.minutes, 0);

  // Shifts outside the pay period only feed weekly / jakso overtime thresholds.
  const contextMinutesByDate: Record<string, number> = { ...minutesByShiftDate };
  for (const entry of options.overtimeContext === false ? [] : input.entries) {
    if (entry.type !== 'WORK_SHIFT' || (entry.date >= periodStart && entry.date <= periodEnd)) continue;
    if (!entry.startIso || !entry.endIso) continue;
    try {
      const total = splitShift(entry).reduce((s, x) => s + x.minutes, 0);
      contextMinutesByDate[entry.date] = (contextMinutesByDate[entry.date] ?? 0) + total;
    } catch {
      // Invalid shifts outside the period are reported in their own period.
    }
  }

  // ---- Base pay -----------------------------------------------------------
  if (isMonthly && options.monthlySalaryLines !== false) {
    const fraction = monthFraction(periodStart, periodEnd);
    if (!fraction.equals(1)) warnings.push(warn('monthlySalaryProrated'));
    const quantity = fraction.toDecimalPlaces(4).toNumber();
    const monthly = (key: string, labelKey: string, category: PayslipLineCategory, rate: Dec): PayslipLine => ({
      key,
      labelKey,
      category,
      quantity,
      unit: 'month',
      rate: toEur(rate),
      amount: toEur(rate.times(fraction)),
    });
    lines.push(monthly('base', 'payslip.base', 'BASE', baseOnly));
    if (!personal.isZero()) lines.push(monthly('personalBonus', 'payslip.personalBonus', 'PERSONAL', personal));
    if (!responsibility.isZero()) lines.push(monthly('responsibilityBonus', 'payslip.responsibilityBonus', 'PERSONAL', responsibility));
  } else if (!isMonthly && workedMinutes > 0) {
    lines.push(line({ key: 'base', labelKey: 'payslip.base', category: 'BASE', minutes: workedMinutes, rate: baseOnly, amount: rateTimesMinutes(baseOnly, workedMinutes) }));
    if (!personal.isZero())
      lines.push(line({ key: 'personalBonus', labelKey: 'payslip.personalBonus', category: 'PERSONAL', minutes: workedMinutes, rate: personal, amount: rateTimesMinutes(personal, workedMinutes) }));
    if (!responsibility.isZero())
      lines.push(line({ key: 'responsibilityBonus', labelKey: 'payslip.responsibilityBonus', category: 'PERSONAL', minutes: workedMinutes, rate: responsibility, amount: rateTimesMinutes(responsibility, workedMinutes) }));
  }

  // ---- Time-based bonuses (aggregated by nameKey) -------------------------
  let overtimeBaseBonus = new D(0); // EUR of bonuses that enter the overtime base
  if (tes && segments.length > 0) {
    const allocations = allocateBonuses(segments, tes.bonusRules, region, baseRate.hourlyRate, tes.regions);
    for (const a of allocations) {
      if (tes.bonusRules.find((r) => r.id === a.ruleId)?.includeInOvertimeBase) overtimeBaseBonus = overtimeBaseBonus.plus(a.amount);
    }
    const byKey = new Map<string, { minutes: number; amounts: number[]; rate?: number }>();
    for (const a of allocations) {
      const rule = tes.bonusRules.find((r) => r.id === a.ruleId)!;
      const cur = byKey.get(a.nameKey) ?? { minutes: 0, amounts: [] };
      cur.minutes += a.minutes;
      cur.amounts.push(a.amount);
      const value = resolveRegionValue(rule.valueByRegion, region, tes.regions) ?? 0;
      const r = rule.type === 'FIXED_EUR' ? value : toEur(hourly.times(value));
      cur.rate = cur.amounts.length === 1 ? r : cur.rate === r ? r : undefined;
      byKey.set(a.nameKey, cur);
    }
    for (const [nameKey, v] of byKey) {
      lines.push(line({ key: nameKey, labelKey: nameKey, category: 'BONUS', minutes: v.minutes, rate: v.rate, amount: sumEur(v.amounts) }));
    }
  }

  // ---- Sunday & public holiday compensation -------------------------------
  const sundayMultiplier = tes?.sundayMultiplier ?? 1;
  const sundayMinutes = segments.filter((s) => s.isoWeekday === 7 || s.isPublicHoliday).reduce((a, s) => a + s.minutes, 0);
  if (sundayMinutes > 0 && sundayMultiplier > 0) {
    const rate = hourly.times(sundayMultiplier);
    lines.push(line({ key: 'sunday', labelKey: 'payslip.sunday', category: 'SUNDAY', minutes: sundayMinutes, rate, amount: rateTimesMinutes(rate, sundayMinutes) }));
  }

  // ---- Overtime -------------------------------------------------------------
  if (Object.keys(contextMinutesByDate).length > 0) {
    const rules = tes?.overtime ?? DEFAULT_OVERTIME;
    const isPeriod = profile.workingTimeModel !== 'GENERAL';
    const ot = overtimeForPeriod(
      calculateOvertime({
        workedMinutesByDate: contextMinutesByDate,
        rules,
        model: profile.workingTimeModel,
        periodAnchorDate: options.periodAnchorDate ?? periodStart,
        thresholdReductionMinutesByDate: isPeriod
          ? jaksoThresholdReductions(options.overtimeContext === false ? entries : input.entries, tes)
          : undefined,
      }),
      periodStart,
      periodEnd,
      profile.workingTimeModel === 'PERIOD_3W' ? 21 : 14,
    );
    const m50 = isPeriod ? (rules.periodFirstTierMultiplier ?? 0.5) : rules.dailyFirstTierMultiplier;
    const m100 = isPeriod ? (rules.periodSecondTierMultiplier ?? 1) : rules.dailySecondTierMultiplier;
    const extra = isMonthly ? 1 : 0; // monthly salary does not cover overtime hours
    // Bonuses marked includeInOvertimeBase raise the hourly pay the premium is
    // computed on, by their average per worked hour in the period (the overtime
    // hour itself already earned its own bonuses on the bonus lines).
    const otBaseExtra = workedMinutes > 0 ? overtimeBaseBonus.times(60).div(workedMinutes) : new D(0);
    const rateFor = (mult: number) => hourly.times(new D(mult).plus(extra)).plus(otBaseExtra.times(mult));
    // GENERAL: weekly OT minutes are reported inside tier50 but priced at weeklyMultiplier.
    const weeklyMinutes = isPeriod ? 0 : ot.details.filter((d) => d.kind === 'WEEKLY').reduce((a, d) => a + d.tier50Minutes, 0);
    const daily50Minutes = ot.tier50Minutes - weeklyMinutes;
    if (ot.tier50Minutes > 0) {
      const parts: Array<{ minutes: number; rate: Dec }> = [];
      if (daily50Minutes > 0) parts.push({ minutes: daily50Minutes, rate: rateFor(m50) });
      if (weeklyMinutes > 0) parts.push({ minutes: weeklyMinutes, rate: rateFor(rules.weeklyMultiplier) });
      const singleRate = parts.every((p) => p.rate.equals(parts[0].rate)) ? parts[0].rate : undefined;
      const amount = singleRate
        ? rateTimesMinutes(singleRate, ot.tier50Minutes)
        : sumEur(parts.map((p) => rateTimesMinutes(p.rate, p.minutes)));
      lines.push(line({ key: 'overtime.50', labelKey: 'payslip.overtime.50', category: 'OVERTIME', minutes: ot.tier50Minutes, rate: singleRate, amount }));
    }
    if (ot.tier100Minutes > 0) {
      const rate = rateFor(m100);
      lines.push(line({ key: 'overtime.100', labelKey: 'payslip.overtime.100', category: 'OVERTIME', minutes: ot.tier100Minutes, rate, amount: rateTimesMinutes(rate, ot.tier100Minutes) }));
    }
  }

  // ---- Sick leave ---------------------------------------------------------
  const sick = entries.filter((e) => e.type === 'SICK_LEAVE');
  if (sick.length > 0) {
    const rules = tes?.sickLeave;
    let paidMinutes = 0;
    let halfMinutes = 0;
    let onset = '';
    let prevDate: string | null = null;
    let statutoryUntil = '';
    let employedMonths: number | null = null;
    // Sick days before the period (in `input.entries`) only set the run state: the
    // onset, the waiting day and how much of the full-pay time is already used.
    const allSick = input.entries
      .filter((e) => e.type === 'SICK_LEAVE' && e.date <= periodEnd)
      .sort((a, b) => a.date.localeCompare(b.date));
    const otherDates = input.entries.filter((e) => e.type !== 'SICK_LEAVE').map((e) => e.date);
    for (const entry of allSick) {
      const inPeriod = entry.date >= periodStart;
      const minutes = absenceMinutes(entry);
      const firstOfRun = prevDate === null || !sameSickRun(prevDate, entry.date, otherDates);
      if (firstOfRun) {
        // Tenure is counted at the onset of each sick run, not at the period start.
        onset = entry.date;
        employedMonths = profile.employmentStartDate ? monthsBetween(profile.employmentStartDate, entry.date) : null;
        statutoryUntil = nthArkipaivaAfter(entry.date, 9);
      }
      prevDate = entry.date;
      const report = (code: string) => {
        if (inPeriod) warnings.push(warn(code, entry));
      };
      if (minutes === null) {
        report('missingShiftTimes');
        continue;
      }
      // TES waiting day (karenssipäivä): the first day of the run is unpaid.
      if (firstOfRun && rules && employedMonths !== null && employedMonths < rules.waitingDayIfEmploymentUnderMonths) {
        report('waitingDay');
        continue;
      }
      const tableDays =
        rules && employedMonths !== null
          ? ([...rules.fullPayDaysByEmploymentMonths].reverse().find((s) => s.minMonths <= employedMonths!)?.days ?? 0)
          : null;
      const shortEmployment = employedMonths !== null && employedMonths < 1;
      if (tableDays === 0 || (tableDays === null && shortEmployment)) {
        // Statutory minimum (Työsopimuslaki 2:11): pay until the end of the 9th
        // arkipäivä after the onset; 50 % when employment has lasted under a month.
        if (entry.date > statutoryUntil) report('sickPayLimitExceeded');
        else if (!inPeriod) continue;
        else if (shortEmployment) halfMinutes += minutes;
        else paidMinutes += minutes;
        continue;
      }
      // TES full-pay days are calendar days from the onset (days off included).
      if (tableDays !== null && entry.date >= addDays(onset, tableDays)) {
        report('sickPayLimitExceeded');
        continue;
      }
      if (inPeriod) paidMinutes += minutes;
    }
    if (isMonthly) {
      // Monthly salary continues during paid sick days; only unpaid portions are deducted.
      const unpaid = sick.reduce((a, e) => a + (absenceMinutes(e) ?? 0), 0) - paidMinutes - halfMinutes;
      const deduction = sumEur([rateTimesMinutes(hourly, unpaid), rateTimesMinutes(hourly.times(0.5), halfMinutes)]);
      if (deduction > 0)
        lines.push(
          line({
            key: 'sick',
            labelKey: 'payslip.sick',
            category: 'SICK',
            minutes: unpaid + halfMinutes,
            rate: halfMinutes ? undefined : hourly,
            amount: -toEur(deduction),
          }),
        );
    } else {
      const total = paidMinutes + halfMinutes;
      if (total > 0) {
        const amount = sumEur([rateTimesMinutes(avgHourly, paidMinutes), rateTimesMinutes(avgHourly.times(0.5), halfMinutes)]);
        lines.push(line({ key: 'sick', labelKey: 'payslip.sick', category: 'SICK', minutes: total, rate: halfMinutes ? undefined : avgHourly, amount }));
      }
    }
  }

  // ---- Annual leave & paid absences ----------------------------------------
  const sumAbsence = (type: CalendarEntry['type']) => {
    let minutes = 0;
    for (const e of entries.filter((x) => x.type === type)) {
      const m = absenceMinutes(e);
      if (m === null) warnings.push(warn('missingShiftTimes', e));
      else minutes += m;
    }
    return minutes;
  };
  const holidayMinutes = sumAbsence('ANNUAL_LEAVE');
  if (holidayMinutes > 0) {
    const holidayPay = rateTimesMinutes(avgHourly, holidayMinutes);
    if (!isMonthly) {
      lines.push(line({ key: 'holiday', labelKey: 'payslip.holiday', category: 'HOLIDAY', minutes: holidayMinutes, rate: avgHourly, amount: holidayPay }));
      if (kta === undefined) warnings.push(warn('holidayPayEstimated'));
    }
    if (options.estimateLomaraha) {
      const rate = tes?.lomarahaRate ?? 0.5;
      lines.push({ key: 'holidayBonus', labelKey: 'payslip.holidayBonus', category: 'HOLIDAY_BONUS', rate, amount: toEur(dec(holidayPay).times(rate)) });
    }
  }
  const paidAbsenceMinutes = sumAbsence('PAID_ABSENCE');
  if (paidAbsenceMinutes > 0 && !isMonthly) {
    lines.push(line({ key: 'paidAbsence', labelKey: 'payslip.paidAbsence', category: 'PAID_ABSENCE', minutes: paidAbsenceMinutes, rate: hourly, amount: rateTimesMinutes(hourly, paidAbsenceMinutes) }));
  }
  if (isMonthly) {
    const unpaidMinutes = sumAbsence('UNPAID_LEAVE');
    if (unpaidMinutes > 0)
      lines.push(line({ key: 'unpaidLeave', labelKey: 'payslip.unpaidLeave', category: 'BASE', minutes: unpaidMinutes, rate: hourly, amount: -rateTimesMinutes(hourly, unpaidMinutes) }));
  }

  // ---- Tax-free reimbursements and fringe benefits ---------------------------
  const reimbursements = reimbursementLines(entries);
  const benefits = benefitLines(profile, periodStart, periodEnd);

  // ---- Totals ---------------------------------------------------------------
  const grossPay = sumEur(lines.map((l) => l.amount));
  const payslip: Payslip = { periodStart, periodEnd, baseRate, lines, grossPay, workedMinutes, warnings };
  if (reimbursements.length > 0) payslip.reimbursements = reimbursements;
  if (benefits.length > 0) payslip.benefits = benefits;
  return payslip;
}

/** Tax-free km, per diem and meal allowances of the period's entries, by travel year. */
export function reimbursementLines(entries: CalendarEntry[]): PayslipLine[] {
  const km = new Map<number, number>();
  const partial = new Map<number, number>();
  const full = new Map<number, number>();
  const meals = new Map<number, number>();
  const bump = (m: Map<number, number>, year: number, n: number) => m.set(year, (m.get(year) ?? 0) + n);
  for (const e of entries) {
    const a = e.allowances;
    if (!a) continue;
    const year = Number(e.date.slice(0, 4));
    if (a.km && a.km > 0) bump(km, year, a.km);
    if (a.perDiem === 'PARTIAL') bump(partial, year, 1);
    else if (a.perDiem === 'FULL') bump(full, year, 1);
    else if (a.meals && a.meals > 0) bump(meals, year, Math.min(2, Math.round(a.meals)));
  }
  const out: PayslipLine[] = [];
  const add = (key: string, unit: 'km' | 'd', quantities: Map<number, number>, rateOf: (r: TravelAllowances) => number) => {
    const parts = [...quantities].map(([year, q]) => ({ q, rate: rateOf(getTravelAllowances(year)) }));
    if (parts.length === 0) return;
    const quantity = parts.reduce((s, p) => s + p.q, 0);
    const amount = sumEur(parts.map((p) => dec(p.rate).times(p.q)));
    const rate = parts.every((p) => p.rate === parts[0].rate) ? parts[0].rate : undefined;
    out.push({ key, labelKey: `payslip.${key}`, category: 'REIMBURSEMENT', quantity, unit, ...(rate !== undefined ? { rate } : {}), amount });
  };
  add('reimbursement.km', 'km', km, (r) => r.kmRate);
  add('reimbursement.partialPerDiem', 'd', partial, (r) => r.partialPerDiem);
  add('reimbursement.fullPerDiem', 'd', full, (r) => r.fullPerDiem);
  add('reimbursement.meal', 'd', meals, (r) => r.mealAllowance);
  return out;
}

/** Fringe benefits of the profile, prorated to the period by calendar days. */
export function benefitLines(profile: UserProfile, periodStart: string, periodEnd: string): PayslipLine[] {
  const list = (profile.fringeBenefits ?? []).filter((b) => b.monthlyValue > 0);
  if (list.length === 0) return [];
  const fraction = monthFraction(periodStart, periodEnd);
  const byKind = new Map<string, Dec>();
  for (const b of list) byKind.set(b.kind, (byKind.get(b.kind) ?? new D(0)).plus(b.monthlyValue));
  return [...byKind].map(([kind, monthly]) => ({
    key: `benefit.${kind.toLowerCase()}`,
    labelKey: `payslip.benefit.${kind.toLowerCase()}`,
    category: 'BENEFIT' as const,
    quantity: fraction.toDecimalPlaces(4).toNumber(),
    unit: 'month' as const,
    rate: toEur(monthly),
    amount: toEur(monthly.times(fraction)),
  }));
}

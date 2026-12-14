/**
 * Annual leave accrual (vuosiloman ansainta) and lomakorvaus for one holiday
 * credit year (lomanmääräytymisvuosi, 1 April – 31 March). PURE TypeScript.
 *
 * Vuosilomalaki 162/2005:
 * - 6 §: a full holiday credit month has at least 14 days at work or days
 *   equivalent to work (työssäolon veroiset päivät).
 * - 7 §: an employee who by contract works under 14 days a month earns a full
 *   month with at least 35 hours. Kilahti reports which rule a month meets; the
 *   35-hour rule only applies to such contracts.
 * - 5 §: 2 days per full month, 2.5 when employment has lasted at least a year
 *   by the end of the credit year; a part day rounds up to a whole day.
 * - 16 §: lomakorvaus for those not earning days (or as compensation at the end
 *   of employment) is 9 % of the pay for time worked in the credit year, 11.5 %
 *   after a year of employment, excluding overtime premiums.
 *
 * Days equivalent to work modelled here: annual leave, paid absence and sick
 * leave (sick leave up to 75 days per credit year, 7 §). Unpaid leave is not.
 * Lomaraha is not statutory: it is estimated with the TES `lomarahaRate`
 * (default 50 %) where the TES gives it.
 */
import { calculatePayslip } from './calculator';
import { dec, sumEur, toEur } from './money';
import type { CalendarEntry, PayslipLineCategory, TesSchema, UserProfile } from './types';

export const SICK_DAYS_EQUIVALENT_CAP = 75;

/** Payslip line categories that count towards the lomakorvaus base. */
const LOMAKORVAUS_CATEGORIES: ReadonlySet<PayslipLineCategory> = new Set(['BASE', 'BONUS', 'SUNDAY', 'PERSONAL', 'SICK', 'PAID_ABSENCE']);

export interface AccrualMonth {
  /** 'YYYY-MM' */
  month: string;
  /** Distinct days at work or equivalent to work. */
  days: number;
  /** Worked hours plus hours of the equivalent absences. */
  hours: number;
  /** Which rule makes it a full holiday credit month, if any. */
  rule: '14_DAYS' | '35_HOURS' | null;
  /** Pay for time worked (lomakorvaus base), EUR. */
  pay: number;
}

export interface AnnualLeaveResult {
  /** First day of the credit year (YYYY-04-01). */
  start: string;
  /** Last day (YYYY+1-03-31). */
  end: string;
  months: AccrualMonth[];
  fullMonths: number;
  /** 2 or 2.5 days per full month (2.5 when the employment start date is unknown). */
  daysPerMonth: 2 | 2.5;
  tenureKnown: boolean;
  /** Earned holiday days, rounded up to whole days. */
  earnedDays: number;
  /** 0.09 or 0.115. */
  lomakorvausRate: number;
  lomakorvausBase: number;
  lomakorvaus: number;
  lomarahaRate: number;
  lomarahaEstimate: number;
}

/** The holiday credit year containing `date`: its first year (2026 for 2026-04-01 … 2027-03-31). */
export function creditYearOf(date: string): number {
  const y = Number(date.slice(0, 4));
  return date.slice(5) >= '04-01' ? y : y - 1;
}

function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

function entryHours(e: CalendarEntry): number {
  if (e.type === 'WORK_SHIFT') {
    if (!e.startIso || !e.endIso) return 0;
    const m = (Date.parse(e.endIso) - Date.parse(e.startIso)) / 60000 - (e.unpaidBreakMinutes ?? 0);
    return Math.max(0, m) / 60;
  }
  if (e.paidHoursOverride !== undefined) return e.paidHoursOverride;
  if (e.startIso && e.endIso) return Math.max(0, (Date.parse(e.endIso) - Date.parse(e.startIso)) / 60000 - (e.unpaidBreakMinutes ?? 0)) / 60;
  return 0;
}

export interface AnnualLeaveInput {
  profile: UserProfile;
  tes: TesSchema | undefined;
  /** Entries of the credit year; earlier entries (sick runs, overtime weeks) may be included. */
  entries: CalendarEntry[];
  /** First year of the credit year, e.g. 2026 for 1.4.2026–31.3.2027. */
  creditYear: number;
}

export function calculateAnnualLeave(input: AnnualLeaveInput): AnnualLeaveResult {
  const { profile, tes, entries, creditYear } = input;
  const start = `${creditYear}-04-01`;
  const end = `${creditYear + 1}-03-31`;
  const employed = profile.employmentStartDate;
  const tenureKnown = employed !== undefined;
  // At least a year of employment by the end of the credit year.
  const longTenure = !employed || employed <= `${creditYear}-04-01`;

  let sickDaysUsed = 0;
  const months: AccrualMonth[] = [];
  for (let i = 0; i < 12; i++) {
    const month = addMonths(start.slice(0, 7), i);
    const mStart = `${month}-01`;
    const mEnd = monthEnd(month);
    const inMonth = entries.filter((e) => e.date >= mStart && e.date <= mEnd).sort((a, b) => a.date.localeCompare(b.date));
    const days = new Set<string>();
    let hours = 0;
    for (const e of inMonth) {
      if (e.type === 'UNPAID_LEAVE') continue;
      if (e.type === 'SICK_LEAVE') {
        if (days.has(e.date)) continue;
        if (sickDaysUsed >= SICK_DAYS_EQUIVALENT_CAP) continue;
        sickDaysUsed += 1;
      }
      days.add(e.date);
      hours += entryHours(e);
    }
    let pay = 0;
    if (inMonth.length > 0) {
      try {
        const p = calculatePayslip({
          profile,
          tes,
          entries,
          periodStart: mStart,
          periodEnd: mEnd,
          options: { includeDeductions: false },
        });
        pay = sumEur(p.lines.filter((l) => LOMAKORVAUS_CATEGORIES.has(l.category)).map((l) => l.amount));
      } catch {
        pay = 0;
      }
    }
    const rule = days.size >= 14 ? '14_DAYS' : hours >= 35 ? '35_HOURS' : null;
    months.push({ month, days: days.size, hours: Math.round(hours * 100) / 100, rule, pay });
  }

  const fullMonths = months.filter((m) => m.rule !== null).length;
  const daysPerMonth = longTenure ? 2.5 : 2;
  const earnedDays = Math.ceil(fullMonths * daysPerMonth);
  const lomakorvausRate = longTenure ? 0.115 : 0.09;
  const lomakorvausBase = sumEur(months.map((m) => m.pay));
  const lomakorvaus = toEur(dec(lomakorvausBase).times(lomakorvausRate));
  const lomarahaRate = tes?.lomarahaRate ?? 0.5;
  return {
    start,
    end,
    months,
    fullMonths,
    daysPerMonth,
    tenureKnown,
    earnedDays,
    lomakorvausRate,
    lomakorvausBase,
    lomakorvaus,
    lomarahaRate,
    lomarahaEstimate: toEur(dec(lomakorvaus).times(lomarahaRate)),
  };
}

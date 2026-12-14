/**
 * Työssäoloehto tracker (unemployment benefit employment condition).
 * PURE TypeScript; money via decimal.js.
 *
 * Rules (Kela "Työttömyystuet" and a-kassa.fi, checked 2026-12-14):
 * - Pay is credited to the calendar month in which it is PAID.
 * - A month with at least 930 € of pay counts as a full month; 465–929.99 €
 *   counts as half a month.
 * - The condition is met with 12 months within a review period
 *   (tarkastelujakso) of 28 months.
 * - Lomaraha and lomakorvaus are left out of the monthly sum.
 * The review period can be extended (illness, military service, studies,
 * caring for a child under 3); that is not modelled.
 */
import { dec, sumEur } from './money';
import type { Payslip } from './types';

export const EMPLOYMENT_CONDITION = {
  fullMonthEur: 930,
  halfMonthEur: 465,
  monthsRequired: 12,
  reviewMonths: 28,
} as const;

/** Pay that counts toward the condition: gross pay without lomaraha. */
export function countablePay(payslip: Pick<Payslip, 'lines'>): number {
  return sumEur(
    payslip.lines
      .filter((l) => l.category !== 'HOLIDAY_BONUS' && l.category !== 'REIMBURSEMENT' && l.category !== 'BENEFIT')
      .map((l) => l.amount),
  );
}

export interface ConditionPayment {
  /** Payday, YYYY-MM-DD. */
  paymentDate: string;
  /** Countable pay (see countablePay). */
  amount: number;
}

export interface ConditionMonth {
  /** 'YYYY-MM' */
  month: string;
  pay: number;
  /** 0, 0.5 or 1. */
  credit: number;
}

export interface EmploymentConditionResult {
  /** Oldest first, all months of the review window. */
  months: ConditionMonth[];
  total: number;
  met: boolean;
  /** Months still missing (0 when met). */
  remaining: number;
  /** Pay needed this month for a full month (0 when it is already full). */
  missingThisMonth: number;
}

function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

export function creditFor(pay: number): number {
  if (pay >= EMPLOYMENT_CONDITION.fullMonthEur) return 1;
  if (pay >= EMPLOYMENT_CONDITION.halfMonthEur) return 0.5;
  return 0;
}

/**
 * The review window of 28 calendar months ending with the month of `asOf`.
 * `manual` adds pay by month (e.g. from jobs before Kilahti was used).
 */
export function employmentCondition(input: {
  payments: ConditionPayment[];
  asOf: string;
  manual?: Record<string, number>;
}): EmploymentConditionResult {
  const last = input.asOf.slice(0, 7);
  const first = addMonths(last, -(EMPLOYMENT_CONDITION.reviewMonths - 1));
  const byMonth = new Map<string, ReturnType<typeof dec>>();
  const add = (month: string, amount: number) => {
    if (month < first || month > last || !Number.isFinite(amount)) return;
    byMonth.set(month, (byMonth.get(month) ?? dec(0)).plus(amount));
  };
  for (const p of input.payments) add(p.paymentDate.slice(0, 7), p.amount);
  for (const [m, a] of Object.entries(input.manual ?? {})) add(m, a);

  const months: ConditionMonth[] = [];
  for (let m = first; m <= last; m = addMonths(m, 1)) {
    const pay = (byMonth.get(m) ?? dec(0)).toDecimalPlaces(2).toNumber();
    months.push({ month: m, pay, credit: creditFor(pay) });
  }
  const total = months.reduce((s, m) => s + m.credit, 0);
  const current = months[months.length - 1];
  return {
    months,
    total,
    met: total >= EMPLOYMENT_CONDITION.monthsRequired,
    remaining: Math.max(0, EMPLOYMENT_CONDITION.monthsRequired - total),
    missingThisMonth: current.credit === 1 ? 0 : dec(EMPLOYMENT_CONDITION.fullMonthEur).minus(current.pay).toDecimalPlaces(2).toNumber(),
  };
}

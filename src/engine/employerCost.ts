/**
 * Employer cost engine (sivukulut) for micro-employers. PURE TypeScript; money
 * via decimal.js, rounded per line.
 *
 * Rates (checked 2026-12-14):
 * - TyEL: Varma "Sosiaalivakuutusmaksut ja rajamäärät" (2027 / 2026). Total
 *   contribution for a small contract employer (payroll under 2 509 500 €)
 *   24.96 % / 24.85 %; temporary employer (tilapäinen työnantaja) 25.96 % /
 *   25.85 %, when it has no permanent employees and pays under 10 638 € /
 *   10 272 € in six months (Ilmarinen for the 2026 limit). The employee pays
 *   7.30 %, so the employer's share is 17.66 % / 17.55 % (small) and
 *   18.66 % / 18.55 % (temporary). The 2027 average over all employers is
 *   17.10 % (Eläkeneuvotteluryhmä, 6 Oct 2026); a small employer pays more
 *   before any insurer-specific rebates, so the default is the small-employer
 *   rate and can be overridden.
 * - Health insurance (työnantajan sairausvakuutusmaksu): 1.87 % / 1.91 %
 *   (vero.fi), for employees aged 16–67.
 * - Unemployment insurance: 0.26 % / 0.31 % on payroll up to 2 568 000 € /
 *   2 509 500 € (Työllisyysrahasto, Varma, Ilmarinen), employees aged 18–64.
 * - Accident insurance about 0.47 % / 0.51 % and group life 0.06 % on average:
 *   both depend on the insurer and the industry, so they are defaults.
 */
import { dec, toEur } from './money';
import { statutoryCoverage } from './statutoryAge';
import { isValidIsoDate } from './isoDate';
import type { AgeGroup, Payslip } from './types';

export interface EmployerRates {
  year: number;
  /** Employer's TyEL share, small contract employer. */
  tyel: number;
  tyelTemporary: number;
  /** Six-month payroll under which an employer without permanent staff can stay a temporary employer. */
  temporaryLimit6m: number;
  health: number;
  unemployment: number;
  unemploymentPayrollLimit: number;
  accident: number;
  groupLife: number;
  /** True when the year is not known and the nearest year was used. */
  estimated: boolean;
}

const RATES: Record<number, Omit<EmployerRates, 'estimated'>> = {
  2026: { year: 2026, tyel: 0.1755, tyelTemporary: 0.1855, temporaryLimit6m: 10272, health: 0.0191, unemployment: 0.0031, unemploymentPayrollLimit: 2509500, accident: 0.0051, groupLife: 0.0006 },
  2027: { year: 2027, tyel: 0.1766, tyelTemporary: 0.1866, temporaryLimit6m: 10638, health: 0.0187, unemployment: 0.0026, unemploymentPayrollLimit: 2568000, accident: 0.0047, groupLife: 0.0006 },
};

export function getEmployerRates(year: number): EmployerRates {
  if (RATES[year]) return { ...RATES[year], estimated: false };
  const known = Object.keys(RATES).map(Number).sort((a, b) => a - b);
  const pick = known.filter((y) => y <= year).pop() ?? known[0];
  return { ...RATES[pick], year, estimated: true };
}

export interface EmployerSettings {
  temporaryEmployer?: boolean;
  /** Overrides: fractions, e.g. 0.171. */
  tyelRate?: number;
  accidentRate?: number;
  groupLifeRate?: number;
  /** Holiday reserve (lomapalkkavaraus) as a fraction of gross, e.g. 0.13. Off when undefined. */
  holidayReserveRate?: number;
}

export interface EmployerCostLine {
  key: 'tyel' | 'health' | 'unemployment' | 'accident' | 'groupLife' | 'holidayReserve';
  rate: number;
  base: number;
  amount: number;
}

export interface EmployerCost {
  rates: EmployerRates;
  /** Cash gross pay. */
  gross: number;
  /** Gross + fringe benefits: the base of the statutory contributions. */
  contributionBase: number;
  lines: EmployerCostLine[];
  /** Sum of the lines. */
  sideCosts: number;
  /** gross + side costs + tax-free reimbursements. */
  total: number;
  /** side costs / gross (0 when gross is 0). */
  sideCostRate: number;
}

/** Completed years of age on `date`. */
function ageOn(birthDate: string, date: string): number {
  const a = Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return date.slice(5) < birthDate.slice(5) ? a - 1 : a;
}

/** Which employer contributions are due for this employee on the payday. */
export function employerCoverage(birthDate: string | undefined, ageGroup: AgeGroup, paymentDate: string) {
  if (birthDate && isValidIsoDate(birthDate)) {
    const c = statutoryCoverage(birthDate, paymentDate);
    const age = ageOn(birthDate, paymentDate);
    return { tyel: c.tyel, unemployment: c.unemployment, health: age >= 16 && age <= 67 };
  }
  return {
    tyel: ageGroup !== 'UNDER_17' && ageGroup !== 'OVER_TYEL_AGE',
    unemployment: ageGroup === '18_TO_64',
    health: ageGroup !== 'OVER_TYEL_AGE',
  };
}

export function calculateEmployerCost(input: {
  payslip: Pick<Payslip, 'grossPay' | 'taxableGross' | 'reimbursements' | 'benefits'>;
  paymentDate: string;
  ageGroup: AgeGroup;
  birthDate?: string;
  settings?: EmployerSettings;
}): EmployerCost {
  const { payslip, paymentDate, settings = {} } = input;
  const rates = getEmployerRates(Number(paymentDate.slice(0, 4)));
  const cover = employerCoverage(input.birthDate, input.ageGroup, paymentDate);
  const gross = payslip.grossPay;
  const base = payslip.taxableGross ?? toEur((payslip.benefits ?? []).reduce((s, l) => s.plus(l.amount), dec(gross)));
  const line = (key: EmployerCostLine['key'], rate: number, b: number): EmployerCostLine => ({ key, rate, base: b, amount: toEur(dec(b).times(rate)) });
  const lines: EmployerCostLine[] = [];
  if (cover.tyel) lines.push(line('tyel', settings.tyelRate ?? (settings.temporaryEmployer ? rates.tyelTemporary : rates.tyel), base));
  if (cover.health) lines.push(line('health', rates.health, base));
  if (cover.unemployment) lines.push(line('unemployment', rates.unemployment, base));
  lines.push(line('accident', settings.accidentRate ?? rates.accident, gross));
  lines.push(line('groupLife', settings.groupLifeRate ?? rates.groupLife, gross));
  if (settings.holidayReserveRate) lines.push(line('holidayReserve', settings.holidayReserveRate, gross));
  const sideCosts = toEur(lines.reduce((s, l) => s.plus(l.amount), dec(0)));
  const reimb = (payslip.reimbursements ?? []).reduce((s, l) => s.plus(l.amount), dec(0));
  return {
    rates,
    gross,
    contributionBase: base,
    lines,
    sideCosts,
    total: toEur(dec(gross).plus(sideCosts).plus(reimb)),
    sideCostRate: gross > 0 ? dec(sideCosts).div(gross).toDecimalPlaces(4).toNumber() : 0,
  };
}

/** Temporary-employer status from the payroll of the last six months. */
export function temporaryEmployerStatus(payroll6m: number, year: number) {
  const limit = getEmployerRates(year).temporaryLimit6m;
  return {
    limit,
    share: limit > 0 ? payroll6m / limit : 0,
    /** At or over 80 % of the limit. */
    near: payroll6m >= 0.8 * limit && payroll6m < limit,
    over: payroll6m >= limit,
  };
}

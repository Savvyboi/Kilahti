import { describe, expect, it } from 'vitest';
import { calculateDeductions } from '../../engine/deductions';
import { getTaxRates, hasTaxRates, TAX_RATES_2025, TAX_RATES_2026 } from '../../engine/taxRates';
import type { AgeGroup, DeductionLine } from '../../engine/types';

const byKey = (lines: DeductionLine[], key: string) =>
  lines.find((l) => l.key === key);

describe('taxRates', () => {
  it('has 2026 rates: TyEL 7.30 % flat, unemployment 0.89 % for 18–64 only', () => {
    expect(TAX_RATES_2026.year).toBe(2026);
    expect(TAX_RATES_2026.tyelEmployee).toEqual({ UNDER_17: 0, UNDER_18: 0.073, '18_TO_64': 0.073, '65_PLUS': 0.073, OVER_TYEL_AGE: 0 });
    expect(TAX_RATES_2026.unemploymentEmployee).toEqual({ UNDER_17: 0, UNDER_18: 0, '18_TO_64': 0.0089, '65_PLUS': 0, OVER_TYEL_AGE: 0 });
    expect(TAX_RATES_2026.tyelMonthlyThreshold).toBe(71.72);
  });

  it('has 2025 rates: TyEL 7.15 %, unemployment 0.59 %, TyEL limit 70.08 EUR', () => {
    expect(TAX_RATES_2025.tyelEmployee['18_TO_64']).toBe(0.0715);
    expect(TAX_RATES_2025.unemploymentEmployee['18_TO_64']).toBe(0.0059);
    expect(TAX_RATES_2025.tyelMonthlyThreshold).toBe(70.08);
  });

  it('getTaxRates returns exact year and falls back to closest known year', () => {
    expect(getTaxRates(2026)).toBe(TAX_RATES_2026);
    expect(getTaxRates(2027).unemploymentEmployee['18_TO_64']).toBe(0.0074);
    expect(getTaxRates(2030).year).toBe(2027);
    expect(getTaxRates(2025)).toBe(TAX_RATES_2025);
    expect(getTaxRates(2020)).toBe(TAX_RATES_2025);
    expect(hasTaxRates(2025)).toBe(true);
    expect(hasTaxRates(2024)).toBe(false);
  });
});

describe('calculateDeductions — TyEL lower earnings limit', () => {
  it('skips TyEL on a whole-month period under 71.72 EUR (2026)', () => {
    const p = { ageGroup: '18_TO_64' as const };
    expect(byKey(calculateDeductions({ grossPay: 71.71, profile: p, year: 2026, fullMonthPeriod: true }).lines, 'tyel')).toBeUndefined();
    expect(byKey(calculateDeductions({ grossPay: 71.72, profile: p, year: 2026, fullMonthPeriod: true }).lines, 'tyel')?.amount).toBe(5.24);
    // Shorter periods cannot know the month's total, so TyEL is withheld.
    expect(byKey(calculateDeductions({ grossPay: 50, profile: p, year: 2026 }).lines, 'tyel')?.amount).toBe(3.65);
  });
});

describe('calculateDeductions — statutory by age group', () => {
  const cases: Array<[AgeGroup, number | undefined, number | undefined]> = [
    ['UNDER_17', undefined, undefined],
    ['UNDER_18', 146, undefined],
    ['18_TO_64', 146, 17.8],
    ['65_PLUS', 146, undefined],
    ['OVER_TYEL_AGE', undefined, undefined],
  ];
  it.each(cases)('%s', (ageGroup, tyel, unemployment) => {
    const r = calculateDeductions({ grossPay: 2000, profile: { ageGroup }, year: 2026 });
    expect(byKey(r.lines, 'tyel')?.amount).toBe(tyel);
    expect(byKey(r.lines, 'tyel')?.rate).toBe(tyel === undefined ? undefined : 0.073);
    expect(byKey(r.lines, 'unemployment')?.amount).toBe(unemployment);
    expect(byKey(r.lines, 'withholding')).toBeUndefined();
    expect(r.netPay).toBeNull(); // gross-only view
    expect(r.total).toBe((tyel ?? 0) + (unemployment ?? 0));
  });

  it('rounds each line to cents half-up', () => {
    // 1234.57 * 0.073 = 90.12361 → 90.12; * 0.0089 = 10.987673 → 10.99
    const r = calculateDeductions({ grossPay: 1234.57, profile: { ageGroup: '18_TO_64' }, year: 2026 });
    expect(byKey(r.lines, 'tyel')?.amount).toBe(90.12);
    expect(byKey(r.lines, 'unemployment')?.amount).toBe(10.99);
    expect(r.total).toBe(101.11);
  });

  it('omits statutory lines when include.statutory === false', () => {
    const r = calculateDeductions({
      grossPay: 2000,
      profile: { ageGroup: '18_TO_64', taxCard: { baseRate: 0.2 } },
      year: 2026,
      include: { statutory: false },
    });
    expect(r.lines.map((l) => l.key)).toEqual(['withholding']);
    expect(r.total).toBe(400);
    expect(r.netPay).toBe(1600);
  });

  it('gross-only with statutory disabled and no union fee yields nothing', () => {
    const r = calculateDeductions({
      grossPay: 2000,
      profile: { ageGroup: '18_TO_64' },
      year: 2026,
      include: { statutory: false },
    });
    expect(r).toEqual({ lines: [], total: 0, netPay: null });
  });
});

describe('calculateDeductions — withholding', () => {
  it('tax card without limit: baseRate on full gross (not reduced by TyEL)', () => {
    const r = calculateDeductions({
      grossPay: 2500,
      profile: { ageGroup: '18_TO_64', taxCard: { baseRate: 0.185 } },
      year: 2026,
    });
    const w = byKey(r.lines, 'withholding')!;
    expect(w.amount).toBe(462.5);
    expect(r.lines.find((l) => l.key === 'withholding')).toMatchObject({ rate: 0.185, labelKey: 'deduction.withholding' });
    // 462.50 + 182.50 + 22.25
    expect(r.total).toBe(667.25);
    expect(r.netPay).toBe(1832.75);
  });

  it('additionalRate without annualIncomeLimit is ignored (baseRate only)', () => {
    const r = calculateDeductions({
      grossPay: 1000,
      profile: { ageGroup: '18_TO_64', taxCard: { baseRate: 0.2, additionalRate: 0.4 } },
      year: 2026,
      include: { statutory: false },
    });
    expect(r.lines[0]).toMatchObject({ amount: 200, rate: 0.2 });
  });

  it('entire period below the limit → baseRate', () => {
    const r = calculateDeductions({
      grossPay: 2000,
      profile: { ageGroup: '18_TO_64', taxCard: { baseRate: 0.2, additionalRate: 0.4, annualIncomeLimit: 30000 } },
      year: 2026,
      incomeEarnedBeforePeriod: 10000,
      include: { statutory: false },
    });
    expect(r.lines[0]).toMatchObject({ amount: 400, rate: 0.2 });
  });

  it('exactly reaching the limit is still baseRate', () => {
    const r = calculateDeductions({
      grossPay: 2000,
      profile: { ageGroup: '18_TO_64', taxCard: { baseRate: 0.2, additionalRate: 0.4, annualIncomeLimit: 12000 } },
      year: 2026,
      incomeEarnedBeforePeriod: 10000,
      include: { statutory: false },
    });
    expect(r.lines[0]).toMatchObject({ amount: 400, rate: 0.2 });
  });

  it('crossing the limit mid-period splits base/additional', () => {
    const r = calculateDeductions({
      grossPay: 2000,
      profile: { ageGroup: '18_TO_64', taxCard: { baseRate: 0.2, additionalRate: 0.4, annualIncomeLimit: 11500 } },
      year: 2026,
      incomeEarnedBeforePeriod: 10000,
      include: { statutory: false },
    });
    // 1500 * 0.2 + 500 * 0.4 = 300 + 200
    expect(r.lines[0].amount).toBe(500);
    expect(r.lines[0].rate).toBeUndefined();
    expect(r.netPay).toBe(1500);
  });

  it('limit already exceeded → additionalRate on everything', () => {
    const r = calculateDeductions({
      grossPay: 2000,
      profile: { ageGroup: '18_TO_64', taxCard: { baseRate: 0.2, additionalRate: 0.4, annualIncomeLimit: 5000 } },
      year: 2026,
      incomeEarnedBeforePeriod: 10000,
      include: { statutory: false },
    });
    expect(r.lines[0]).toMatchObject({ amount: 800, rate: 0.4 });
  });

  it('defaults incomeEarnedBeforePeriod to 0', () => {
    const r = calculateDeductions({
      grossPay: 3000,
      profile: { ageGroup: '18_TO_64', taxCard: { baseRate: 0.1, additionalRate: 0.3, annualIncomeLimit: 2000 } },
      year: 2026,
      include: { statutory: false },
    });
    // 2000*0.1 + 1000*0.3
    expect(r.lines[0].amount).toBe(500);
  });

  it('rounds withholding to cents', () => {
    const r = calculateDeductions({
      grossPay: 1234.56,
      profile: { ageGroup: '18_TO_64', taxCard: { baseRate: 0.185 } },
      year: 2026,
      include: { statutory: false },
    });
    // 228.3936 → 228.39
    expect(r.lines[0].amount).toBe(228.39);
    expect(r.netPay).toBe(1006.17);
  });

  it('zero gross yields zero amounts', () => {
    const r = calculateDeductions({
      grossPay: 0,
      profile: { ageGroup: '18_TO_64', taxCard: { baseRate: 0.2 } },
      year: 2026,
    });
    expect(r.total).toBe(0);
    expect(r.netPay).toBe(0);
  });
});

describe('calculateDeductions — union fee', () => {
  it('percentage of gross', () => {
    const r = calculateDeductions({
      grossPay: 2345.67,
      profile: { ageGroup: '18_TO_64', unionFeeRate: 0.013 },
      year: 2026,
      include: { statutory: false },
    });
    // 30.49371 → 30.49
    expect(r.lines).toEqual([{ key: 'union', labelKey: 'deduction.union', rate: 0.013, amount: 30.49 }]);
  });

  it('fixed EUR', () => {
    const r = calculateDeductions({
      grossPay: 2000,
      profile: { ageGroup: '18_TO_64', unionFeeFixedEur: 25.555 },
      year: 2026,
      include: { statutory: false },
    });
    expect(r.lines).toEqual([{ key: 'union', labelKey: 'deduction.union', amount: 25.56 }]);
  });

  it('rate takes precedence over fixed when both set', () => {
    const r = calculateDeductions({
      grossPay: 1000,
      profile: { ageGroup: '18_TO_64', unionFeeRate: 0.015, unionFeeFixedEur: 99 },
      year: 2026,
      include: { statutory: false },
    });
    expect(r.lines[0].amount).toBe(15);
  });

  it('zero rate falls through to fixed; zero both → no line', () => {
    const a = calculateDeductions({
      grossPay: 1000,
      profile: { ageGroup: '18_TO_64', unionFeeRate: 0, unionFeeFixedEur: 20 },
      year: 2026,
      include: { statutory: false },
    });
    expect(a.lines[0].amount).toBe(20);
    const b = calculateDeductions({
      grossPay: 1000,
      profile: { ageGroup: '18_TO_64', unionFeeRate: 0, unionFeeFixedEur: 0 },
      year: 2026,
      include: { statutory: false },
    });
    expect(b.lines).toEqual([]);
  });

  it('full stack: order, total and net', () => {
    const r = calculateDeductions({
      grossPay: 3000,
      profile: { ageGroup: '18_TO_64', taxCard: { baseRate: 0.22 }, unionFeeRate: 0.012 },
      year: 2026,
    });
    expect(r.lines.map((l) => l.key)).toEqual(['withholding', 'tyel', 'unemployment', 'union']);
    // 660 + 219 + 26.70 + 36
    expect(r.total).toBe(941.7);
    expect(r.netPay).toBe(2058.3);
  });

  it('union + statutory still returned in gross-only mode', () => {
    const r = calculateDeductions({
      grossPay: 1000,
      profile: { ageGroup: '65_PLUS', unionFeeFixedEur: 10 },
      year: 2026,
    });
    expect(r.lines.map((l) => l.key)).toEqual(['tyel', 'union']);
    expect(r.total).toBe(83);
    expect(r.netPay).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import {
  FALLBACK_LABELS,
  formatEur,
  formatPeriod,
  generateDisputeMessage,
  isDiscrepancy,
  verifyPayslip,
} from '../../engine/verification';
import type { EmployerPayslipLine, Payslip, VerificationRow } from '../../engine/types';

function makePayslip(overrides: Partial<Payslip> = {}): Payslip {
  return {
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    baseRate: { unit: 'HOURLY', tesMinimum: 13, effectiveRate: 13, hourlyRate: 13, source: 'TES' },
    lines: [
      { key: 'base', labelKey: 'payslip.base', category: 'BASE', quantity: 100, unit: 'h', rate: 13, amount: 1300 },
      { key: 'bonus.evening', labelKey: 'bonus.evening', category: 'BONUS', quantity: 20.5, unit: 'h', rate: 4.5, amount: 92.25 },
      { key: 'bonus.night', labelKey: 'bonus.night', category: 'BONUS', quantity: 10, unit: 'h', rate: 5, amount: 50 },
      { key: 'sunday', labelKey: 'payslip.sunday', category: 'SUNDAY', quantity: 8, unit: 'h', rate: 13, amount: 104 },
    ],
    grossPay: 1546.25,
    deductions: [
      { key: 'withholding', labelKey: 'deduction.withholding', rate: 0.2, amount: 309.25 },
      { key: 'tyel', labelKey: 'deduction.tyel', rate: 0.073, amount: 112.88 },
      { key: 'unemployment', labelKey: 'deduction.unemployment', rate: 0.0089, amount: 13.76 },
    ],
    totalDeductions: 435.89,
    netPay: 1110.36,
    workedMinutes: 6000,
    warnings: [],
    ...overrides,
  };
}

const matchingEmployer = (): EmployerPayslipLine[] => [
  { key: 'base', amount: 1300 },
  { key: 'bonus.evening', amount: 92.25 },
  { key: 'bonus.night', amount: 50 },
  { key: 'sunday', amount: 104 },
  { key: 'gross', amount: 1546.25 },
  { key: 'withholding', amount: 309.25 },
  { key: 'tyel', amount: 112.88 },
  { key: 'unemployment', amount: 13.76 },
  { key: 'net', amount: 1110.36 },
];

const withAmount = (lines: EmployerPayslipLine[], key: string, amount: number) =>
  lines.map((l) => (l.key === key ? { ...l, amount } : l));

const row = (rows: VerificationRow[], key: string) => rows.find((r) => r.key === key)!;

describe('verifyPayslip', () => {
  it('everything matches → all OK, no discrepancies', () => {
    const res = verifyPayslip(makePayslip(), matchingEmployer());
    expect(res.toleranceEur).toBe(0.05);
    expect(res.hasDiscrepancies).toBe(false);
    expect(res.totalDifference).toBe(0);
    expect(res.rows.map((r) => r.key)).toEqual([
      'base', 'bonus.evening', 'bonus.night', 'sunday', 'gross', 'withholding', 'tyel', 'unemployment', 'net',
    ]);
    expect(res.rows.every((r) => r.status === 'OK')).toBe(true);
    expect(row(res.rows, 'base').labelKey).toBe('payslip.base');
  });

  it('tolerance edges: exactly 0.05 OK, 0.06 flagged (both directions, no float drift)', () => {
    const p = makePayslip();
    expect(row(verifyPayslip(p, withAmount(matchingEmployer(), 'bonus.evening', 92.2)).rows, 'bonus.evening')).toMatchObject({ status: 'OK', difference: -0.05 });
    expect(row(verifyPayslip(p, withAmount(matchingEmployer(), 'bonus.evening', 92.3)).rows, 'bonus.evening')).toMatchObject({ status: 'OK', difference: 0.05 });
    expect(row(verifyPayslip(p, withAmount(matchingEmployer(), 'bonus.evening', 92.19)).rows, 'bonus.evening')).toMatchObject({ status: 'UNDERPAID', difference: -0.06 });
    expect(row(verifyPayslip(p, withAmount(matchingEmployer(), 'bonus.evening', 92.31)).rows, 'bonus.evening')).toMatchObject({ status: 'OVERPAID', difference: 0.06 });
  });

  it('custom tolerance', () => {
    const res = verifyPayslip(makePayslip(), withAmount(matchingEmployer(), 'base', 1299), { toleranceEur: 1 });
    expect(res.toleranceEur).toBe(1);
    expect(row(res.rows, 'base').status).toBe('OK');
  });

  it('earnings: employer lower → UNDERPAID, higher → OVERPAID', () => {
    const res = verifyPayslip(makePayslip(), withAmount(withAmount(matchingEmployer(), 'bonus.night', 40), 'sunday', 110));
    expect(row(res.rows, 'bonus.night')).toMatchObject({ status: 'UNDERPAID', calculated: 50, employer: 40, difference: -10 });
    expect(row(res.rows, 'sunday')).toMatchObject({ status: 'OVERPAID', difference: 6 });
    expect(res.hasDiscrepancies).toBe(true);
  });

  it('deductions are inverted: larger employer deduction → UNDERPAID', () => {
    let res = verifyPayslip(makePayslip(), withAmount(matchingEmployer(), 'withholding', 320));
    expect(row(res.rows, 'withholding')).toMatchObject({ status: 'UNDERPAID', difference: 10.75 });
    res = verifyPayslip(makePayslip(), withAmount(matchingEmployer(), 'tyel', 100));
    expect(row(res.rows, 'tyel')).toMatchObject({ status: 'OVERPAID', difference: -12.88 });
  });

  it('missing employer line → MISSING_ON_PAYSLIP; extra employer line → NOT_CALCULATED', () => {
    const employer = matchingEmployer().filter((l) => l.key !== 'bonus.night');
    employer.push({ key: 'custom.meal', label: 'Ateriakorvaus', amount: 12.5 });
    const res = verifyPayslip(makePayslip(), employer);
    expect(row(res.rows, 'bonus.night')).toMatchObject({ status: 'MISSING_ON_PAYSLIP', employer: null, calculated: 50, difference: -50 });
    expect(row(res.rows, 'custom.meal')).toMatchObject({ status: 'NOT_CALCULATED', calculated: null, employer: 12.5, difference: 12.5, label: 'Ateriakorvaus' });
    expect(res.rows[res.rows.length - 1].key).toBe('custom.meal');
  });

  it('zero calculated line absent from payslip is OK', () => {
    const p = makePayslip({
      lines: [...makePayslip().lines, { key: 'overtime.50', labelKey: 'x', category: 'OVERTIME', amount: 0 }],
    });
    expect(row(verifyPayslip(p, matchingEmployer()).rows, 'overtime.50').status).toBe('OK');
  });

  it('synthetic gross/net rows only appear when employer provides them', () => {
    const employer = matchingEmployer().filter((l) => l.key !== 'gross' && l.key !== 'net');
    const res = verifyPayslip(makePayslip(), employer);
    expect(res.rows.find((r) => r.key === 'gross')).toBeUndefined();
    expect(res.rows.find((r) => r.key === 'net')).toBeUndefined();
    expect(res.hasDiscrepancies).toBe(false);
  });

  it('sums duplicate employer keys and keeps first label', () => {
    const employer = matchingEmployer().filter((l) => l.key !== 'base');
    employer.push({ key: 'base', label: 'Tuntipalkka', amount: 650 }, { key: 'base', label: 'x', amount: 650 });
    const res = verifyPayslip(makePayslip(), employer);
    expect(row(res.rows, 'base')).toMatchObject({ status: 'OK', employer: 1300, label: 'Tuntipalkka' });
  });

  it('second duplicate label fills in when first has none', () => {
    const res = verifyPayslip(makePayslip(), [{ key: 'base', amount: 600 }, { key: 'base', label: 'Palkka', amount: 700 }]);
    expect(row(res.rows, 'base').label).toBe('Palkka');
  });

  it('sums duplicate calculated keys', () => {
    const p = makePayslip({
      lines: [
        { key: 'base', labelKey: 'b', category: 'BASE', amount: 0.1 },
        { key: 'base', labelKey: 'b', category: 'BASE', amount: 0.2 },
      ],
      grossPay: 0.3,
      deductions: undefined,
      netPay: undefined,
    });
    expect(row(verifyPayslip(p, [{ key: 'base', amount: 0.3 }]).rows, 'base')).toMatchObject({ calculated: 0.3, difference: 0, status: 'OK' });
  });

  it('totalDifference: net diff when both nets present', () => {
    const employer = withAmount(withAmount(matchingEmployer(), 'net', 1100.36), 'gross', 1500);
    expect(verifyPayslip(makePayslip(), employer).totalDifference).toBe(-10);
  });

  it('totalDifference: gross diff when no calculated net (no tax card); employer net is informational', () => {
    const p = makePayslip({ deductions: undefined, totalDeductions: undefined, netPay: undefined });
    const employer = withAmount(matchingEmployer(), 'gross', 1536.25).filter((l) => !['withholding', 'tyel', 'unemployment'].includes(l.key));
    const res = verifyPayslip(p, employer);
    expect(res.totalDifference).toBe(-10);
    expect(row(res.rows, 'net').status).toBe('NOT_CALCULATED');
    expect(isDiscrepancy(row(res.rows, 'net'))).toBe(false);
    expect(row(res.rows, 'gross').status).toBe('UNDERPAID');
  });

  it('employer net only with no tax card → no discrepancy', () => {
    const p = makePayslip({ deductions: undefined, netPay: undefined });
    const employer = matchingEmployer().filter((l) => !['withholding', 'tyel', 'unemployment', 'gross'].includes(l.key));
    const res = verifyPayslip(p, employer);
    expect(res.hasDiscrepancies).toBe(false);
  });

  it('totalDifference: sum of earnings row diffs when neither gross nor net given', () => {
    const employer = [
      { key: 'base', amount: 1290 },
      { key: 'bonus.evening', amount: 92.25 },
      { key: 'bonus.night', amount: 45 },
      { key: 'sunday', amount: 104 },
      { key: 'withholding', amount: 300 },
    ];
    expect(verifyPayslip(makePayslip(), employer).totalDifference).toBe(-15);
  });

  it('empty employer payslip → everything missing', () => {
    const res = verifyPayslip(makePayslip(), []);
    expect(res.rows.filter((r) => r.status === 'MISSING_ON_PAYSLIP')).toHaveLength(7);
    // Every earnings line is missing, so the employer is short by the whole gross.
    expect(res.totalDifference).toBe(-1546.25);
  });

  it('totalDifference counts a line missing from the payslip and an employer-only line', () => {
    const employer = [
      { key: 'base', amount: 1290 },
      { key: 'bonus.night', amount: 45 },
      { key: 'sunday', amount: 104 },
      { key: 'custom-1', amount: 10 },
    ];
    // evening (92.25) missing: -92.25 - 15 (other diffs as above) + 10 extra
    expect(verifyPayslip(makePayslip(), employer).totalDifference).toBe(-97.25);
  });

  it('has fallback labels for every engine line key', () => {
    for (const key of ['personalBonus', 'responsibilityBonus', 'unpaidLeave', 'bonus.saturdayEveningSundayRate']) {
      expect(FALLBACK_LABELS.fi[key]).toBeTruthy();
      expect(FALLBACK_LABELS.en[key]).toBeTruthy();
    }
  });
});

describe('formatting helpers', () => {
  it('formatEur fi/en, thousands, negative, signed', () => {
    expect(formatEur(12.34, 'fi')).toBe('12,34 €');
    expect(formatEur(12.34, 'en')).toBe('€12.34');
    expect(formatEur(1234567.5, 'fi')).toBe('1 234 567,50 €');
    expect(formatEur(1234567.5, 'en')).toBe('€1,234,567.50');
    expect(formatEur(-12.3, 'fi')).toBe('-12,30 €');
    expect(formatEur(-12.3, 'en')).toBe('-€12.30');
    expect(formatEur(5, 'en', true)).toBe('+€5.00');
    expect(formatEur(0, 'fi', true)).toBe('0,00 €');
    expect(formatEur(-0, 'fi')).toBe('0,00 €');
  });

  it('formatPeriod', () => {
    expect(formatPeriod('2026-11-01', '2026-11-30', 'fi')).toBe('1.11.–30.11.2026');
    expect(formatPeriod('2026-12-15', '2027-01-14', 'fi')).toBe('15.12.2026–14.1.2027');
    expect(formatPeriod('2026-11-01', '2026-11-30', 'en')).toBe('1 November – 30 November 2026');
    expect(formatPeriod('2026-12-15', '2027-01-14', 'en')).toBe('15 December 2026 – 14 January 2027');
  });
});

describe('generateDisputeMessage', () => {
  const p = makePayslip();
  const employer = [
    ...withAmount(withAmount(withAmount(matchingEmployer(), 'bonus.evening', 80), 'net', 1098.11), 'gross', 1534),
    { key: 'custom.x', label: 'Muu lisä', amount: 3 },
  ].filter((l) => l.key !== 'bonus.night');
  const result = verifyPayslip(p, employer);

  it('Finnish payroll message', () => {
    const msg = generateDisputeMessage({ result, payslip: p, locale: 'fi', employeeName: 'Matti Meikäläinen' });
    expect(msg).toContain('Hei,\n\nkävin läpi palkkalaskelmani ajalta 1.11.–30.11.2026');
    expect(msg).toContain('- Iltalisä (20,5 h): oma laskelmani 92,25 €, palkkalaskelmassa 80,00 €, erotus -12,25 €');
    expect(msg).toContain('- Yölisä (10 h): puuttuu palkkalaskelmasta, oma laskelmani 50,00 €');
    expect(msg).toContain('- Bruttopalkka: oma laskelmani 1 546,25 €, palkkalaskelmassa 1 534,00 €, erotus -12,25 €');
    expect(msg).toContain('- Muu lisä: palkkalaskelmassa 3,00 €, mutta en löytänyt riviä');
    expect(msg).toContain('Laskelmani mukaan palkkaa näyttäisi puuttuvan yhteensä 12,25 €.');
    expect(msg).toContain('Voisitteko tarkistaa asian');
    expect(msg.endsWith('Ystävällisin terveisin\nMatti Meikäläinen')).toBe(true);
    expect(msg).not.toContain('Peruspalkka');
  });

  it('English payroll message without name', () => {
    const msg = generateDisputeMessage({ result, payslip: p, locale: 'en' });
    expect(msg).toContain('I went through my payslip for 1 November – 30 November 2026');
    expect(msg).toContain('- Evening bonus (20.5 h): my calculation €92.25, payslip €80.00, difference -€12.25');
    expect(msg).toContain('- Night bonus (10 h): missing from the payslip, my calculation €50.00');
    expect(msg).toContain('- Muu lisä: €3.00 on the payslip');
    expect(msg).toContain('a total of €12.25 appears to be missing from my pay.');
    expect(msg).toContain('Could you please check this');
    expect(msg.endsWith('Best regards')).toBe(true);
  });

  it('shop steward variants', () => {
    const fi = generateDisputeMessage({ result, payslip: p, locale: 'fi', recipient: 'shopSteward' });
    expect(fi).toContain('pyytäisin apuasi palkkalaskelmani tarkistamisessa.');
    expect(fi).toContain('Voisitko auttaa selvittämään asiaa palkanlaskennan kanssa');
    const en = generateDisputeMessage({ result, payslip: p, locale: 'en', recipient: 'shopSteward' });
    expect(en).toContain('I would like to ask for your help with my payslip.');
    expect(en).toContain('Could you help me clarify this with payroll');
  });

  it('custom labels override fallbacks; unknown keys fall back to key', () => {
    const r = verifyPayslip(p, [...matchingEmployer(), { key: 'mystery', amount: 1 }], {});
    const msg = generateDisputeMessage({ result: r, payslip: p, locale: 'en', labels: { mystery: 'Mystery item' } });
    expect(msg).toContain('- Mystery item: €1.00 on the payslip');
    const r2 = verifyPayslip(p, [...matchingEmployer(), { key: 'mystery', amount: 1 }]);
    expect(generateDisputeMessage({ result: r2, payslip: p, locale: 'fi' })).toContain('- mystery: palkkalaskelmassa 1,00 €');
    // positive total
    expect(generateDisputeMessage({ result: r2, payslip: p, locale: 'fi' })).not.toContain('Laskelmani mukaan');
  });

  it('positive total difference wording', () => {
    const r = verifyPayslip(p, withAmount(withAmount(matchingEmployer(), 'sunday', 114), 'net', 1120.36));
    expect(generateDisputeMessage({ result: r, payslip: p, locale: 'fi' })).toContain('palkkalaskelman summa on yhteensä 10,00 € suurempi');
    expect(generateDisputeMessage({ result: r, payslip: p, locale: 'en' })).toContain('the payslip total is €10.00 higher');
  });

  it('day units and month units', () => {
    const p2 = makePayslip({
      lines: [
        { key: 'sick', labelKey: 's', category: 'SICK', quantity: 2, unit: 'd', amount: 200 },
        { key: 'base', labelKey: 'b', category: 'BASE', quantity: 1, unit: 'month', amount: 2500 },
      ],
      grossPay: 2700,
      deductions: [],
      netPay: undefined,
    });
    const r = verifyPayslip(p2, [{ key: 'sick', amount: 100 }, { key: 'base', amount: 2400 }]);
    const fi = generateDisputeMessage({ result: r, payslip: p2, locale: 'fi' });
    expect(fi).toContain('- Sairausajan palkka (2 pv):');
    expect(fi).toContain('- Peruspalkka: oma laskelmani 2 500,00 €');
    expect(generateDisputeMessage({ result: r, payslip: p2, locale: 'en' })).toContain('- Sick pay (2 d):');
  });

  it('no discrepancies → short matching note', () => {
    const ok = verifyPayslip(p, matchingEmployer());
    expect(generateDisputeMessage({ result: ok, payslip: p, locale: 'fi' })).toBe(
      'Palkkalaskelma ajalta 1.11.–30.11.2026 vastaa omaa laskelmaani (toleranssi ±0,05 €). Eroja ei löytynyt.',
    );
    expect(generateDisputeMessage({ result: ok, payslip: p, locale: 'en' })).toBe(
      'The payslip for 1 November – 30 November 2026 matches my own calculation (tolerance ±€0.05). No discrepancies found.',
    );
  });

  it('deduction discrepancy appears with fallback label', () => {
    const r = verifyPayslip(p, withAmount(matchingEmployer(), 'tyel', 120));
    expect(generateDisputeMessage({ result: r, payslip: p, locale: 'fi' })).toContain('- Työeläkemaksu (TyEL): oma laskelmani 112,88 €, palkkalaskelmassa 120,00 €, erotus +7,12 €');
  });
});

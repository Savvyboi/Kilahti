/**
 * Phase 4 engine: employer cost and Tulorekisteri income types.
 */
import { describe, expect, it } from 'vitest';
import { calculateEmployerCost, employerCoverage, getEmployerRates, temporaryEmployerStatus } from '../../engine/employerCost';
import { incomeTypeFor, payrollSummaryCsv, summarizeByIncomeType } from '../../engine/tulorekisteri';
import type { PayslipLine } from '../../engine/types';

describe('employer rates', () => {
  it('has the checked 2026 and 2027 figures', () => {
    expect(getEmployerRates(2027)).toMatchObject({ tyel: 0.1766, tyelTemporary: 0.1866, temporaryLimit6m: 10638, health: 0.0187, unemployment: 0.0026, accident: 0.0047, groupLife: 0.0006, estimated: false });
    expect(getEmployerRates(2026)).toMatchObject({ tyel: 0.1755, tyelTemporary: 0.1855, temporaryLimit6m: 10272, health: 0.0191, unemployment: 0.0031, estimated: false });
    expect(getEmployerRates(2028)).toMatchObject({ year: 2028, tyel: 0.1766, estimated: true });
    expect(getEmployerRates(2020)).toMatchObject({ tyel: 0.1755, estimated: true });
  });
});

describe('calculateEmployerCost', () => {
  it('adds the side costs line by line', () => {
    const c = calculateEmployerCost({ payslip: { grossPay: 2000 }, paymentDate: '2027-01-15', ageGroup: '18_TO_64' });
    expect(c.lines.map((l) => [l.key, l.amount])).toEqual([
      ['tyel', 353.2],
      ['health', 37.4],
      ['unemployment', 5.2],
      ['accident', 9.4],
      ['groupLife', 1.2],
    ]);
    expect(c.sideCosts).toBe(406.4);
    expect(c.total).toBe(2406.4);
    expect(c.sideCostRate).toBe(0.2032);
  });

  it('uses the temporary-employer rate, overrides, benefits, reimbursements and a holiday reserve', () => {
    const c = calculateEmployerCost({
      payslip: { grossPay: 1000, taxableGross: 1100, reimbursements: [{ key: 'km', labelKey: '', category: 'REIMBURSEMENT', amount: 50 }] },
      paymentDate: '2027-03-31',
      ageGroup: '18_TO_64',
      settings: { temporaryEmployer: true, accidentRate: 0.01, holidayReserveRate: 0.13 },
    });
    const by = Object.fromEntries(c.lines.map((l) => [l.key, l]));
    expect(by.tyel).toMatchObject({ rate: 0.1866, base: 1100, amount: 205.26 });
    expect(by.accident).toMatchObject({ base: 1000, amount: 10 });
    expect(by.holidayReserve.amount).toBe(130);
    expect(c.total).toBe(Number((1000 + c.sideCosts + 50).toFixed(2)));
    expect(calculateEmployerCost({ payslip: { grossPay: 1000 }, paymentDate: '2027-01-01', ageGroup: '18_TO_64', settings: { tyelRate: 0.171 } }).lines[0].amount).toBe(171);
  });

  it('follows the age limits', () => {
    // 16-year-old: health only (plus accident and group life).
    expect(employerCoverage('2010-06-15', 'UNDER_17', '2027-01-15')).toEqual({ tyel: false, unemployment: false, health: true });
    // Turned 18 in December 2026: unemployment from January.
    expect(employerCoverage('2008-12-10', '18_TO_64', '2027-01-15')).toEqual({ tyel: true, unemployment: true, health: true });
    // 68 years old: no health insurance, TyEL until the upper age.
    expect(employerCoverage('1958-05-01', '65_PLUS', '2027-01-15')).toEqual({ tyel: true, unemployment: false, health: false });
    expect(employerCoverage(undefined, 'OVER_TYEL_AGE', '2027-01-15')).toEqual({ tyel: false, unemployment: false, health: false });
    expect(employerCoverage(undefined, 'UNDER_17', '2027-01-15')).toEqual({ tyel: false, unemployment: false, health: true });
    const teen = calculateEmployerCost({ payslip: { grossPay: 500 }, paymentDate: '2027-01-15', ageGroup: 'UNDER_17', birthDate: '2010-06-15' });
    expect(teen.lines.map((l) => l.key)).toEqual(['health', 'accident', 'groupLife']);
    expect(calculateEmployerCost({ payslip: { grossPay: 0 }, paymentDate: '2027-01-15', ageGroup: '18_TO_64' }).sideCostRate).toBe(0);
  });

  it('warns near the temporary-employer limit', () => {
    expect(temporaryEmployerStatus(8000, 2027)).toEqual({ limit: 10638, share: 8000 / 10638, near: false, over: false });
    expect(temporaryEmployerStatus(9000, 2027).near).toBe(true);
    expect(temporaryEmployerStatus(10638, 2027)).toMatchObject({ near: false, over: true });
  });
});

describe('Tulorekisteri income types', () => {
  const line = (key: string, category: PayslipLine['category'], amount = 10): PayslipLine => ({ key, labelKey: key, category, amount });

  it('maps every line kind to the vero.fi code', () => {
    const codes = [
      line('base', 'BASE'),
      line('sick', 'SICK'),
      line('holiday', 'HOLIDAY'),
      line('paidAbsence', 'PAID_ABSENCE'),
      line('holidayBonus', 'HOLIDAY_BONUS'),
      line('overtime.50', 'OVERTIME'),
      line('sunday', 'SUNDAY'),
      line('personalBonus', 'PERSONAL'),
      line('bonus.evening', 'BONUS'),
      line('bonus.eveningSunday', 'BONUS'),
      line('bonus.night', 'BONUS'),
      line('bonus.saturday', 'BONUS'),
      line('bonus.sundayEvening', 'BONUS'),
      line('bonus.shiftLeader', 'BONUS'),
      line('weeklyRest', 'BONUS'),
      line('lomakorvaus', 'HOLIDAY'),
      line('km', 'REIMBURSEMENT'),
      line('phone', 'BENEFIT'),
    ].map((l) => incomeTypeFor(l)?.code ?? null);
    expect(codes).toEqual(['201', '201', '201', '201', '213', '235', '221', '238', '206', '206', '236', '211', '221', '216', '232', '234', null, null]);
  });

  it('sums by code and writes a semicolon CSV', () => {
    const payslip = { lines: [line('base', 'BASE', 1000), line('sick', 'SICK', 80), line('bonus.evening', 'BONUS', 45.5), line('overtime.50', 'OVERTIME', 30), line('overtime.100', 'OVERTIME', 20), line('km', 'REIMBURSEMENT', 12)] };
    const s = summarizeByIncomeType(payslip);
    expect(s.rows).toEqual([
      { code: '201', nameFi: 'Aikapalkka', amount: 1080, keys: ['base', 'sick'] },
      { code: '206', nameFi: 'Iltatyökorvaus', amount: 45.5, keys: ['bonus.evening'] },
      { code: '235', nameFi: 'Ylityökorvaus', amount: 50, keys: ['overtime.50', 'overtime.100'] },
    ]);
    expect(s.unmapped.map((l) => l.key)).toEqual(['km']);
    const csv = payrollSummaryCsv([{ name: '=Anna; "A"', periodStart: '2027-01-01', periodEnd: '2027-01-31', paymentDate: '2027-02-15', payslip }]);
    expect(csv.split('\r\n')).toEqual([
      'Työntekijä;Jakso alkaa;Jakso päättyy;Maksupäivä;Tulolaji;Selite;Summa €',
      `"'=Anna; ""A""";2027-01-01;2027-01-31;2027-02-15;201;Aikapalkka;1080.00`,
      `"'=Anna; ""A""";2027-01-01;2027-01-31;2027-02-15;206;Iltatyökorvaus;45.50`,
      `"'=Anna; ""A""";2027-01-01;2027-01-31;2027-02-15;235;Ylityökorvaus;50.00`,
      '',
    ]);
  });
});

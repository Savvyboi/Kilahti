/**
 * Phase 2 engine features: Working Time Act checks, annual leave accrual,
 * reimbursements and fringe benefits, planned vs actual. Expected values by hand.
 */
import { describe, expect, it } from 'vitest';
import { calculateAnnualLeave, creditYearOf } from '../../engine/annualLeave';
import { calculatePayslip, reimbursementLines } from '../../engine/calculator';
import { checkCompliance, mondayOf, restGaps } from '../../engine/compliance';
import { plannedVsActual } from '../../engine/plannedActual';
import { getTravelAllowances } from '../../engine/taxRates/travel';
import { verifyPayslip } from '../../engine/verification';
import type { CalendarEntry, TesSchema, UserProfile } from '../../engine/types';

function profile(p: Partial<UserProfile> = {}): UserProfile {
  return { id: 'u', tesId: 'fixture', jobTitleId: 'h', experienceYears: 0, region: 'PKS', employmentType: 'HOURLY', workingTimeModel: 'GENERAL', ageGroup: '18_TO_64', ...p };
}

const tes: TesSchema = {
  id: 'fixture',
  name: { fi: 'F', en: 'F' },
  union: 'X',
  validFrom: '2026-01-01',
  validTo: '2027-12-31',
  standardWeeklyHours: 40,
  monthlyToHourlyDivisor: 160,
  sundayMultiplier: 1,
  regions: ['PKS'],
  vaativuustasot: [{ id: 'H', label: { fi: 'H', en: 'H' }, jobTitles: [{ id: 'h', fi: 'h', en: 'h' }], unit: 'HOURLY', tiers: [{ minYears: 0, ratesByRegion: { PKS: 20 } }] }],
  bonusRules: [],
  overtime: { dailyThresholdHours: 8, dailyFirstTierHours: 2, dailyFirstTierMultiplier: 0.5, dailySecondTierMultiplier: 1, weeklyThresholdHours: 40, weeklyMultiplier: 0.5 },
  lomarahaRate: 0.5,
};

let seq = 0;
const shift = (date: string, from: string, to: string, extra: Partial<CalendarEntry> = {}): CalendarEntry => {
  const next = to <= from;
  const endDate = next ? new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10) : date;
  const off = (d: string) => (d >= '2026-03-29' && d < '2026-10-25') || (d >= '2027-03-28' && d < '2027-10-31') ? '+03:00' : '+02:00';
  return { id: `s${++seq}`, date, type: 'WORK_SHIFT', startIso: `${date}T${from}:00${off(date)}`, endIso: `${endDate}T${to}:00${off(endDate)}`, ...extra };
};

// ---------------------------------------------------------------------------
// 2.3 Working Time Act
// ---------------------------------------------------------------------------

describe('compliance', () => {
  it('flags under 11 h between shifts (9 h in jaksotyö)', () => {
    // Ilta 14–22 then Aamu 07–15 next day: 9 h rest.
    const entries = [shift('2026-11-02', '14:00', '22:00'), shift('2026-11-03', '07:00', '15:00')];
    const general = checkCompliance({ entries, model: 'GENERAL', start: '2026-11-01', end: '2026-11-30' });
    expect(general.filter((f) => f.code === 'DAILY_REST')).toEqual([
      { code: 'DAILY_REST', severity: 'violation', date: '2026-11-03', entryId: entries[1].id, restMinutes: 540, requiredMinutes: 660 },
    ]);
    const period = checkCompliance({ entries, model: 'PERIOD_3W', start: '2026-11-01', end: '2026-11-30' });
    expect(period.filter((f) => f.code === 'DAILY_REST')).toEqual([]);
    expect(restGaps(entries)[0].minutes).toBe(540);
  });

  it('flags a week without 35 h of rest', () => {
    // Mon–Sun 2026-11-02..08 every day 08–16: longest rest 16 h; the weeks around are free.
    const week = ['02', '03', '04', '05', '06', '07', '08'].map((d) => shift(`2026-11-${d}`, '08:00', '16:00'));
    const f = checkCompliance({ entries: week, model: 'GENERAL', start: '2026-11-02', end: '2026-11-08' }).filter((x) => x.code === 'WEEKLY_REST');
    expect(f).toEqual([]); // rest before Monday 08:00 is open-ended
    // Add the weeks around: Sun 01 and Mon 09 shifts close the open ends.
    const closed = [shift('2026-11-01', '20:00', '23:00'), ...week, shift('2026-11-09', '06:00', '14:00')];
    const g = checkCompliance({ entries: closed, model: 'GENERAL', start: '2026-11-02', end: '2026-11-08' }).filter((x) => x.code === 'WEEKLY_REST');
    expect(g).toEqual([{ code: 'WEEKLY_REST', severity: 'violation', date: '2026-11-02', week: '2026-W45', restMinutes: 960, requiredMinutes: 2100 }]);
  });

  it('a week with a 35 h break passes', () => {
    // Mon–Fri 08–16, next Mon 08–16: Fri 16 -> Mon 08 = 64 h.
    const entries = ['02', '03', '04', '05', '06', '09'].map((d) => shift(`2026-11-${d}`, '08:00', '16:00'));
    expect(checkCompliance({ entries, model: 'GENERAL', start: '2026-11-02', end: '2026-11-08' }).filter((x) => x.code === 'WEEKLY_REST')).toEqual([]);
  });

  it('lists weekday public holidays unless the TES says there is no arkipyhäkorvaus', () => {
    const f = checkCompliance({ entries: [], model: 'GENERAL', start: '2026-12-01', end: '2026-12-31' });
    // 6.12. is a Sunday in 2026; 25.12. Fri, 26.12. Sat.
    expect(f.map((x) => `${x.date}:${x.holidayId}`)).toEqual(['2026-12-25:christmasDay', '2026-12-26:stStephensDay']);
    expect(checkCompliance({ entries: [], model: 'GENERAL', start: '2026-12-01', end: '2026-12-31', tes: { ...tes, midweekHolidayCompensation: false } })).toEqual([]);
  });

  it('mondayOf', () => {
    expect(mondayOf('2026-11-08')).toBe('2026-11-02');
    expect(mondayOf('2026-11-02')).toBe('2026-11-02');
  });
});

// ---------------------------------------------------------------------------
// 2.2 Annual leave
// ---------------------------------------------------------------------------

describe('annual leave accrual', () => {
  it('credit year of a date', () => {
    expect(creditYearOf('2026-03-31')).toBe(2025);
    expect(creditYearOf('2026-04-01')).toBe(2026);
  });

  it('14-day and 35-hour months, 9 % lomakorvaus in the first year', () => {
    // Started 2026-05-01 (under a year by 31.3.2027): 2 days / month, 9 %.
    // May: 14 shifts of 4 h (14 days). June: 5 shifts of 8 h (40 h, 35 h rule). July: 2 shifts of 8 h (none).
    const may = Array.from({ length: 14 }, (_, i) => shift(`2026-05-${String(i + 4).padStart(2, '0')}`, '08:00', '12:00'));
    const june = ['01', '02', '03', '04', '05'].map((d) => shift(`2026-06-${d}`, '08:00', '16:00'));
    const july = ['06', '07'].map((d) => shift(`2026-07-${d}`, '08:00', '16:00'));
    const r = calculateAnnualLeave({ profile: profile({ employmentStartDate: '2026-05-01' }), tes, entries: [...may, ...june, ...july], creditYear: 2026 });
    expect(r.months.slice(1, 4).map((m) => [m.month, m.days, m.hours, m.rule])).toEqual([
      ['2026-05', 14, 56, '14_DAYS'],
      ['2026-06', 5, 40, '35_HOURS'],
      ['2026-07', 2, 16, null],
    ]);
    expect(r.fullMonths).toBe(2);
    expect(r.daysPerMonth).toBe(2);
    expect(r.earnedDays).toBe(4);
    // pay: May 56 h * 20 = 1120 + Sunday pay (Sun 10th, 17th, Ascension Thu 14th: 12 h * 20 = 240);
    // June 40 * 20 = 800; July 16 * 20 = 320 -> 2480; 9 % = 223.20; lomaraha 50 % = 111.60
    expect(r.lomakorvausBase).toBe(2480);
    expect(r.lomakorvausRate).toBe(0.09);
    expect(r.lomakorvaus).toBe(223.2);
    expect(r.lomarahaEstimate).toBe(111.6);
  });

  it('2.5 days and 11.5 % after a year; part days round up; overtime premium excluded', () => {
    // One full month (14 days of 10 h: 2 h daily OT each) -> 2.5 days -> 3 days.
    const days = Array.from({ length: 14 }, (_, i) => shift(`2026-09-${String(i + 1).padStart(2, '0')}`, '08:00', '18:00'));
    const r = calculateAnnualLeave({ profile: profile({ employmentStartDate: '2020-01-01' }), tes, entries: days, creditYear: 2026 });
    expect(r.earnedDays).toBe(3);
    expect(r.lomakorvausRate).toBe(0.115);
    // base 140 h * 20 = 2800 + Sunday pay (Sun 6th, 13th: 20 h * 20 = 400) = 3200; the OT premium
    // lines are left out. 11.5 % = 368.00
    expect(r.lomakorvausBase).toBe(3200);
    expect(r.lomakorvaus).toBe(368);
  });

  it('sick days count as days at work, unpaid leave does not', () => {
    const sick: CalendarEntry[] = Array.from({ length: 10 }, (_, i) => ({ id: `k${i}`, date: `2026-10-${String(i + 1).padStart(2, '0')}`, type: 'SICK_LEAVE', paidHoursOverride: 8 }));
    const unpaid: CalendarEntry[] = Array.from({ length: 10 }, (_, i) => ({ id: `u${i}`, date: `2026-10-${String(i + 11).padStart(2, '0')}`, type: 'UNPAID_LEAVE', paidHoursOverride: 8 }));
    const r = calculateAnnualLeave({ profile: profile(), tes, entries: [...sick, ...unpaid], creditYear: 2026 });
    expect(r.months[6]).toMatchObject({ month: '2026-10', days: 10, hours: 80, rule: '35_HOURS' });
    expect(r.tenureKnown).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 2.5 Reimbursements & benefits
// ---------------------------------------------------------------------------

describe('travel allowances', () => {
  it('has the official 2026 and 2027 figures', () => {
    expect(getTravelAllowances(2026)).toMatchObject({ kmRate: 0.55, partialPerDiem: 25, fullPerDiem: 54, mealAllowance: 13.5 });
    expect(getTravelAllowances(2027)).toMatchObject({ kmRate: 0.58, partialPerDiem: 25, fullPerDiem: 55, mealAllowance: 13.75 });
    expect(getTravelAllowances(2030).year).toBe(2027);
    expect(getTravelAllowances(2020).year).toBe(2026);
  });

  it('prices km by travel year and keeps per diem and meals apart', () => {
    const lines = reimbursementLines([
      shift('2026-12-30', '08:00', '16:00', { allowances: { km: 100, perDiem: 'FULL' } }),
      shift('2027-01-04', '08:00', '16:00', { allowances: { km: 100, meals: 1 } }),
      shift('2027-01-05', '08:00', '16:00', { allowances: { perDiem: 'PARTIAL', meals: 2 } }), // meals ignored with per diem
    ]);
    // km: 100 * 0.55 + 100 * 0.58 = 113.00, no single rate
    expect(lines).toEqual([
      { key: 'reimbursement.km', labelKey: 'payslip.reimbursement.km', category: 'REIMBURSEMENT', quantity: 200, unit: 'km', amount: 113 },
      { key: 'reimbursement.partialPerDiem', labelKey: 'payslip.reimbursement.partialPerDiem', category: 'REIMBURSEMENT', quantity: 1, unit: 'd', rate: 25, amount: 25 },
      { key: 'reimbursement.fullPerDiem', labelKey: 'payslip.reimbursement.fullPerDiem', category: 'REIMBURSEMENT', quantity: 1, unit: 'd', rate: 54, amount: 54 },
      { key: 'reimbursement.meal', labelKey: 'payslip.reimbursement.meal', category: 'REIMBURSEMENT', quantity: 1, unit: 'd', rate: 13.75, amount: 13.75 },
    ]);
  });

  it('benefits are taxed, reimbursements are paid tax-free', () => {
    // 8 h * 20 = 160 gross; phone benefit 20 €/month for a whole month.
    // taxable 180; withholding 20 % = 36; TyEL 7.30 % of 180 = 13.14; unemployment 0.89 % = 1.60;
    // union 1 % of cash 160 = 1.60. Total 52.34. Net = 160 - 52.34 + 0.55*10 = 113.16
    const p = calculatePayslip({
      profile: profile({ taxCard: { baseRate: 0.2 }, unionFeeRate: 0.01, fringeBenefits: [{ kind: 'PHONE', monthlyValue: 20 }] }),
      tes,
      entries: [shift('2026-11-02', '08:00', '16:00', { allowances: { km: 10 } })],
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
    });
    expect(p.grossPay).toBe(160);
    expect(p.benefits).toEqual([{ key: 'benefit.phone', labelKey: 'payslip.benefit.phone', category: 'BENEFIT', quantity: 1, unit: 'month', rate: 20, amount: 20 }]);
    expect(p.taxableGross).toBe(180);
    expect(p.deductions!.map((d) => [d.key, d.amount])).toEqual([
      ['withholding', 36],
      ['tyel', 13.14],
      ['unemployment', 1.6],
      ['union', 1.6],
    ]);
    expect(p.netPay).toBe(113.16);
    const v = verifyPayslip(p, [{ key: 'reimbursement.km', amount: 5.5 }]);
    expect(v.rows.find((r) => r.key === 'reimbursement.km')?.status).toBe('OK');
  });

  it('prorates benefits for a two-week period', () => {
    // 14/30 * 30 = 14.00
    const p = calculatePayslip({ profile: profile({ fringeBenefits: [{ kind: 'LUNCH', monthlyValue: 30 }] }), tes, entries: [], periodStart: '2026-11-02', periodEnd: '2026-11-15', options: { includeDeductions: false } });
    expect(p.benefits![0].amount).toBe(14);
  });
});

// ---------------------------------------------------------------------------
// 2.1 Planned vs actual
// ---------------------------------------------------------------------------

describe('planned vs actual', () => {
  it('reports the overrun', () => {
    const e = shift('2026-11-02', '14:00', '22:40', { plannedStartIso: '2026-11-02T14:00:00+02:00', plannedEndIso: '2026-11-02T22:00:00+02:00' });
    expect(plannedVsActual(e)).toEqual({ startDeltaMinutes: 0, endDeltaMinutes: 40, extraMinutes: 40 });
    expect(plannedVsActual(shift('2026-11-02', '14:00', '22:00'))).toBeNull();
  });
});

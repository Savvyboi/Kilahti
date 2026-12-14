/**
 * Phase 3 engine: työssäoloehto, commuting deduction, shift-work load,
 * milestones. Expected values by hand.
 */
import { describe, expect, it } from 'vitest';
import { commuteDeduction, getCommuteRates } from '../../engine/commuteDeduction';
import { countablePay, creditFor, employmentCondition } from '../../engine/employmentCondition';
import { checkFatigue, nightMinutes } from '../../engine/fatigue';
import { experienceStep, hoursReview, timeBankBalance } from '../../engine/milestones';
import type { CalendarEntry, TesSchema, UserProfile } from '../../engine/types';

let seq = 0;
const off = (d: string) => ((d >= '2026-03-29' && d < '2026-10-25') || (d >= '2027-03-28' && d < '2027-10-31') ? '+03:00' : '+02:00');
const next = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const shift = (date: string, from: string, to: string, extra: Partial<CalendarEntry> = {}): CalendarEntry => {
  const end = to <= from ? next(date) : date;
  return { id: `s${++seq}`, date, type: 'WORK_SHIFT', startIso: `${date}T${from}:00${off(date)}`, endIso: `${end}T${to}:00${off(end)}`, ...extra };
};

describe('työssäoloehto', () => {
  it('credits pay to the payment month: 930 € full, 465 € half', () => {
    expect([creditFor(929.99), creditFor(930), creditFor(465), creditFor(464.99)]).toEqual([0.5, 1, 0.5, 0]);
    const r = employmentCondition({
      asOf: '2026-12-14',
      payments: [
        { paymentDate: '2026-12-05', amount: 500 },
        { paymentDate: '2026-12-19', amount: 430 },
        { paymentDate: '2026-11-15', amount: 600 },
        { paymentDate: '2024-08-31', amount: 5000 }, // before the 28-month window
      ],
      manual: { '2024-09': 2000, '2026-11': 100 },
    });
    expect(r.months).toHaveLength(28);
    expect(r.months[0]).toEqual({ month: '2024-09', pay: 2000, credit: 1 });
    expect(r.months.at(-2)).toEqual({ month: '2026-11', pay: 700, credit: 0.5 });
    expect(r.months.at(-1)).toEqual({ month: '2026-12', pay: 930, credit: 1 });
    expect(r.total).toBe(2.5);
    expect(r.met).toBe(false);
    expect(r.remaining).toBe(9.5);
    expect(r.missingThisMonth).toBe(0);
  });

  it('is met at 12 months and tells what is missing this month', () => {
    const payments = Array.from({ length: 12 }, (_, i) => ({ paymentDate: `2026-${String(i + 1).padStart(2, '0')}-15`, amount: 1000 }));
    payments[11].amount = 700;
    const r = employmentCondition({ asOf: '2026-12-31', payments });
    expect(r.total).toBe(11.5);
    expect(r.missingThisMonth).toBe(230);
    expect(employmentCondition({ asOf: '2026-12-31', payments: payments.map((p) => ({ ...p, amount: 1000 })) }).met).toBe(true);
  });

  it('leaves lomaraha out of countable pay', () => {
    expect(
      countablePay({
        lines: [
          { key: 'base', labelKey: '', category: 'BASE', amount: 1000 },
          { key: 'holidayBonus', labelKey: '', category: 'HOLIDAY_BONUS', amount: 400 },
          { key: 'holiday', labelKey: '', category: 'HOLIDAY', amount: 300 },
          { key: 'km', labelKey: '', category: 'REIMBURSEMENT', amount: 20 },
        ],
      }),
    ).toBe(1300);
  });
});

describe('commuting deduction', () => {
  it('uses the vero.fi figures and marks the 2027 km rate as an estimate', () => {
    expect(getCommuteRates(2026)).toEqual({ year: 2026, carPerKm: 0.28, omavastuu: 800, maxDeduction: 7000, kmRateEstimated: false });
    expect(getCommuteRates(2027)).toEqual({ year: 2027, carPerKm: 0.28, omavastuu: 900, maxDeduction: 7800, kmRateEstimated: true });
    expect(getCommuteRates(2030).kmRateEstimated).toBe(true);
    expect(getCommuteRates(2020).year).toBe(2020);
  });

  it('allows the car for trips that start or end 00–05 and uses the ticket for the rest', () => {
    const entries = [
      shift('2026-03-02', '21:00', '05:00'), // to work 21:00 (ticket), home 05:00 (car)
      shift('2026-03-03', '04:30', '12:30'), // to work 04:30 (car), home 12:30 (ticket)
      shift('2026-03-04', '08:00', '16:00'), // both ticket
      { id: 'sick', date: '2026-03-05', type: 'SICK_LEAVE' as const },
      shift('2027-01-04', '08:00', '16:00'), // other year
    ];
    const r = commuteDeduction({ entries, year: 2026, kmOneWay: 25, publicTransportTripEur: 3.2 });
    expect(r).toMatchObject({ shifts: 3, nightTrips: 2, carTrips: 2, publicTransportTrips: 4 });
    expect(r.carCost).toBe(14); // 2 × 25 km × 0.28
    expect(r.publicTransportCost).toBe(12.8);
    expect(r.total).toBe(26.8);
    expect(r.deduction).toBe(0); // under the 800 € omavastuu
    expect(commuteDeduction({ entries, year: 2026, kmOneWay: 25 }).deduction).toBeNull();
  });

  it('applies the omavastuu and the maximum', () => {
    const entries = Array.from({ length: 200 }, (_, i) => shift(new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), '08:00', '16:00'));
    const r = commuteDeduction({ entries, year: 2026, kmOneWay: 40, carAlways: true });
    expect(r.carCost).toBe(4480); // 400 trips × 40 km × 0.28
    expect(r.deduction).toBe(3680);
    const far = commuteDeduction({ entries, year: 2026, kmOneWay: 100, carAlways: true });
    expect(far.deduction).toBe(7000);
  });
});

describe('shift-work load', () => {
  it('counts night minutes between 23 and 06 local time, across DST', () => {
    expect(nightMinutes('2026-11-02T22:00:00+02:00', '2026-11-03T07:00:00+02:00')).toBe(420);
    expect(nightMinutes('2026-11-02T14:00:00+02:00', '2026-11-02T22:00:00+02:00')).toBe(0);
    // 28 Mar 2027 clocks go 03:00 → 04:00: 23:00–06:00 local is 6 real hours.
    expect(nightMinutes('2027-03-27T23:00:00+02:00', '2027-03-28T06:00:00+03:00')).toBe(420);
  });

  it('flags quick returns, more than three nights in a row and weeks over 48 h', () => {
    const nights = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'].map((d) => shift(d, '22:00', '07:00'));
    const quick = [shift('2026-11-09', '14:00', '22:00'), shift('2026-11-10', '06:00', '14:00')];
    // 12 h rest between these: not a quick return (11 h or less is).
    const long = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'].map((d) => shift(d, '06:00', '18:00'));
    const f = checkFatigue([...nights, ...quick, ...long], '2026-11-01', '2026-11-30');
    expect(f).toEqual([
      { code: 'NIGHT_RUN', date: '2026-11-05', value: 4 },
      { code: 'QUICK_RETURN', date: '2026-11-10', value: 480 },
      { code: 'LONG_WEEK', date: '2026-11-16', value: 60 * 60 },
    ]);
    expect(checkFatigue(nights.slice(0, 3), '2026-11-01', '2026-11-30')).toEqual([]);
  });
});

describe('milestones', () => {
  const tes = {
    id: 't',
    regions: ['PKS'],
    vaativuustasot: [
      { id: 'A', label: { fi: 'A', en: 'A' }, unit: 'HOURLY', jobTitles: [], tiers: [{ minYears: 0, ratesByRegion: { PKS: 12 } }, { minYears: 3, ratesByRegion: { PKS: 13 } }, { minYears: 6, ratesByRegion: { PKS: 14 } }] },
    ],
  } as unknown as TesSchema;
  const profile = (p: Partial<UserProfile>): UserProfile => ({ id: 'p', tesId: 't', vaativuustasoId: 'A', experienceYears: 1, region: 'PKS', employmentType: 'HOURLY', workingTimeModel: 'GENERAL', ageGroup: '18_TO_64', ...p });

  it('dates the next kokemuslisä step', () => {
    expect(experienceStep(profile({}), tes, '2026-12-14')).toBeNull();
    const s = experienceStep(profile({ milestones: { experienceNextYearDate: '2027-03-01' } }), tes, '2026-12-14');
    expect(s).toEqual({ yearReached: false, soon: false, nextTier: { minYears: 3, date: '2028-03-01', rate: 13 } });
    const close = experienceStep(profile({ experienceYears: 2, milestones: { experienceNextYearDate: '2027-01-10' } }), tes, '2026-12-14');
    expect(close).toEqual({ yearReached: false, soon: true, nextTier: { minYears: 3, date: '2027-01-10', rate: 13 } });
    const top = experienceStep(profile({ experienceYears: 7, milestones: { experienceNextYearDate: '2026-12-01' } }), tes, '2026-12-14');
    expect(top).toEqual({ yearReached: true, soon: false, nextTier: null });
  });

  it('averages weekly hours for the variable-hours review', () => {
    const entries = Array.from({ length: 26 }, (_, i) => shift(new Date(Date.UTC(2026, 5, 15 + 7 * i)).toISOString().slice(0, 10), '08:00', '18:00', { unpaidBreakMinutes: 30 }));
    const r = hoursReview(entries, { contractMinWeeklyHours: 5 }, '2025-03-01', '2026-12-14');
    expect(r.avgWeekly6m).toBe(9.5);
    expect(r.avgWeekly12m).toBe(4.8);
    expect(r.aboveMinimum).toBe(true);
    expect(r.nextReviewDate).toBe('2026-03-01');
    expect(r.reviewDue).toBe(true);
    const reviewed = hoursReview(entries, { lastHoursReviewDate: '2026-06-30' }, undefined, '2026-12-14');
    expect([reviewed.nextReviewDate, reviewed.reviewDue, reviewed.aboveMinimum]).toEqual(['2027-06-30', false, false]);
    expect(hoursReview([], undefined, undefined, '2026-12-14').nextReviewDate).toBeNull();
  });

  it('sums the time bank', () => {
    expect(timeBankBalance([{ id: 'a', date: '2026-01-01', hours: 7.5 }, { id: 'b', date: '2026-02-01', hours: -2.25 }, { id: 'c', date: '2026-02-02', hours: 0.1 }])).toBe(5.35);
    expect(timeBankBalance(undefined)).toBe(0);
  });
});

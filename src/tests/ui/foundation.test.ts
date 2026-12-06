import { describe, expect, it } from 'vitest';
import { getTes } from '../../engine/tes/registry';
import type { CalendarEntry, UserProfile } from '../../engine/types';
import { fmtMoney, fmtMoneySigned, fmtRange, fmtRangeShort, parseDecimal } from '../../ui/lib/format';
import { isPayPeriodConfig, nextPeriod, periodFor, previousPeriod } from '../../ui/lib/periods';
import { isoToHhmm, isoWeekNumber, monthGrid, normalizeHhmm, shiftIsoRange } from '../../ui/lib/time';
import { computeDays, computePeriod, computeWeekTotals } from '../../ui/model/compute';

describe('time helpers', () => {
  it('normalizes typed times', () => {
    expect(normalizeHhmm('7')).toBe('07:00');
    expect(normalizeHhmm('730')).toBe('07:30');
    expect(normalizeHhmm('7.30')).toBe('07:30');
    expect(normalizeHhmm('22:00')).toBe('22:00');
    expect(normalizeHhmm('24:00')).toBeNull();
    expect(normalizeHhmm('abc')).toBeNull();
  });

  it('builds shift ranges with Helsinki offsets, wrapping past midnight', () => {
    expect(shiftIsoRange('2026-11-25', '22:00', '06:00')).toEqual({
      startIso: '2026-11-25T22:00:00+02:00',
      endIso: '2026-11-26T06:00:00+02:00',
    });
    expect(shiftIsoRange('2026-06-10', '07:00', '15:00').startIso).toBe('2026-06-10T07:00:00+03:00');
    expect(isoToHhmm('2026-06-10T07:30:00+03:00')).toBe('07:30');
  });

  it('builds full ISO-week month grids', () => {
    const g = monthGrid('2026-11');
    expect(g[0][0]).toBe('2026-10-26');
    expect(g[g.length - 1][6]).toBe('2026-12-06');
    expect(g).toHaveLength(6);
    expect(isoWeekNumber('2026-11-16')).toBe(47);
    expect(isoWeekNumber('2027-01-01')).toBe(53);
  });
});

describe('pay periods', () => {
  it('resolves month, half-month and two-week periods', () => {
    expect(periodFor('2026-11-20', { kind: 'MONTH' })).toEqual({ start: '2026-11-01', end: '2026-11-30' });
    expect(periodFor('2026-02-20', { kind: 'HALF_MONTH' })).toEqual({ start: '2026-02-16', end: '2026-02-28' });
    expect(periodFor('2026-02-15', { kind: 'HALF_MONTH' })).toEqual({ start: '2026-02-01', end: '2026-02-15' });
    const tw = { kind: 'TWO_WEEKS', anchor: '2026-11-16' } as const;
    expect(periodFor('2026-11-29', tw)).toEqual({ start: '2026-11-16', end: '2026-11-29' });
    expect(periodFor('2026-11-15', tw)).toEqual({ start: '2026-11-02', end: '2026-11-15' });
    expect(periodFor('2027-01-04', tw)).toEqual({ start: '2026-12-28', end: '2027-01-10' });
    expect(nextPeriod({ start: '2026-11-16', end: '2026-11-29' }, tw).start).toBe('2026-11-30');
    expect(previousPeriod({ start: '2026-11-01', end: '2026-11-30' }, { kind: 'MONTH' }).start).toBe('2026-10-01');
  });

  it('validates stored config', () => {
    expect(isPayPeriodConfig({ kind: 'MONTH' })).toBe(true);
    expect(isPayPeriodConfig({ kind: 'TWO_WEEKS' })).toBe(false);
    expect(isPayPeriodConfig(null)).toBe(false);
  });
});

describe('format', () => {
  it('formats money and ranges per locale', () => {
    expect(fmtMoney(1234.5, 'fi')).toBe('1 234,50');
    expect(fmtMoney(1234.5, 'en')).toBe('1,234.50');
    expect(fmtMoneySigned(-0.5, 'fi')).toBe('-0,50');
    expect(fmtMoneySigned(2, 'en')).toBe('+2.00');
    expect(fmtRange('2026-11-16', '2026-11-29', 'fi')).toBe('16.–29.11.2026');
    expect(fmtRange('2026-11-30', '2026-12-13', 'fi')).toBe('30.11.–13.12.2026');
    expect(fmtRange('2026-11-16', '2026-11-29', 'en')).toBe('16–29 Nov 2026');
    expect(fmtRangeShort('2026-11-16', '2026-11-29', 'fi')).toBe('16.–29.11.');
    expect(fmtRangeShort('2026-11-16', '2026-11-29', 'en')).toBe('16–29 Nov');
    // Across a year end the short form drops both years.
    expect(fmtRangeShort('2026-12-28', '2027-01-10', 'fi')).toBe('28.12.–10.1.');
    expect(fmtRangeShort('2026-12-28', '2027-01-10', 'en')).toBe('28 Dec – 10 Jan');
  });

  it('parses typed decimals', () => {
    expect(parseDecimal('12,5')).toBe(12.5);
    expect(parseDecimal(' 1 234.50 € ')).toBe(1234.5);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('x')).toBeNull();
  });
});

describe('compute', () => {
  const profile: UserProfile = {
    id: 'p',
    tesId: 'kaupan-tes-2026',
    jobTitleId: 'myyja',
    experienceYears: 0,
    region: 'MUU_SUOMI',
    employmentType: 'HOURLY',
    workingTimeModel: 'GENERAL',
    ageGroup: '18_TO_64',
    taxCard: { baseRate: 0.2 },
  };
  const tes = getTes('kaupan-tes-2026');
  const entries: CalendarEntry[] = [
    { id: 'a', date: '2026-11-17', type: 'WORK_SHIFT', ...shiftIsoRange('2026-11-17', '14:00', '22:00'), unpaidBreakMinutes: 30 },
    { id: 'b', date: '2026-11-19', type: 'SICK_LEAVE', paidHoursOverride: 7.5 },
  ];
  const period = { start: '2026-11-16', end: '2026-11-29' };

  it('computes per-day results and week totals', () => {
    const days = computeDays(profile, tes, entries, period);
    expect(days.size).toBe(2);
    const shift = days.get('2026-11-17')!;
    expect(shift.paidHours).toBe(7.5);
    expect(shift.lines.some((l) => l.key.startsWith('bonus.'))).toBe(true);
    expect(shift.amount).toBeGreaterThan(0);
    expect(days.get('2026-11-19')!.paidHours).toBe(7.5);
    const weeks = monthGrid('2026-11');
    const totals = computeWeekTotals(weeks, days, isoWeekNumber);
    const w47 = totals.find((t) => t.isoWeek === 47)!;
    expect(w47.paidHours).toBe(15);
    expect(w47.amount).toBeCloseTo(shift.amount + days.get('2026-11-19')!.amount, 2);
  });

  it('computes the period with deductions and flags dates of mismatching lines', () => {
    const days = computeDays(profile, tes, entries, period);
    const none = computePeriod(profile, tes, entries, period, [], days);
    expect(none.payslip?.netPay).toBeDefined();
    expect(none.verification).toBeNull();
    const base = none.payslip!.lines.find((l) => l.key === 'base')!;
    const r = computePeriod(profile, tes, entries, period, [{ key: 'base', amount: base.amount - 10 }], days);
    expect(r.flaggedKeys.has('base')).toBe(true);
    expect([...r.flaggedDates]).toEqual(['2026-11-17']);
  });

  it('day results of sick days follow their sick run like the period does', () => {
    // Employment under a month: the run's first day is a waiting day (0 €), later days are paid
    // at 50 %. Each day must agree with the period, also for a run that started before the grid.
    const newHire = { ...profile, employmentStartDate: '2026-11-01' };
    const sick: CalendarEntry[] = ['2026-11-12', '2026-11-13', '2026-11-16', '2026-11-17'].map((date, i) => ({
      id: `s${i}`,
      date,
      type: 'SICK_LEAVE',
      paidHoursOverride: 7.5,
    }));
    const days = computeDays(newHire, tes, sick, period);
    expect(days.get('2026-11-16')!.amount).toBeGreaterThan(0);
    const p = computePeriod(newHire, tes, sick, period, [], days).payslip!;
    const sum = (days.get('2026-11-16')!.amount + days.get('2026-11-17')!.amount);
    expect(sum).toBeCloseTo(p.lines.find((l) => l.key === 'sick')!.amount, 2);
    const fresh = computeDays(newHire, tes, sick.slice(2), period);
    expect(fresh.get('2026-11-16')!.amount).toBe(0); // a new run: waiting day
  });

  it('an unpaid sick day of a monthly employee is a deduction, not paid hours', () => {
    const monthly = { ...profile, employmentType: 'MONTHLY' as const, employmentStartDate: '2026-11-10' };
    const days = computeDays(monthly, tes, [{ id: 's', date: '2026-11-19', type: 'SICK_LEAVE', paidHoursOverride: 7.5 }], period);
    const d = days.get('2026-11-19')!;
    expect(d.amount).toBeLessThan(0);
    expect(d.paidHours).toBe(0);
  });

  it('returns empty results without a profile', () => {
    expect(computeDays(null, undefined, entries, period).get('2026-11-17')!.amount).toBe(0);
    expect(computePeriod(null, undefined, entries, period, [], new Map()).payslip).toBeNull();
  });
});

describe('isFlaggedRow', () => {
  it('flags blank rows only after the payslip total is entered', async () => {
    const { isFlaggedRow } = await import('../../ui/model/compute');
    const missing = { key: 'sick', calculated: 10, employer: null, difference: -10, status: 'MISSING_ON_PAYSLIP' as const };
    expect(isFlaggedRow(missing, [{ key: 'base', amount: 1 }])).toBe(false);
    expect(isFlaggedRow(missing, [{ key: 'gross', amount: 1 }])).toBe(true);
    const ok = { ...missing, employer: 10, difference: 0, status: 'OK' as const };
    expect(isFlaggedRow(ok, [{ key: 'gross', amount: 1 }])).toBe(false);
  });
});

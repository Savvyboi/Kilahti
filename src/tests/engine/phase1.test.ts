/**
 * Phase 1 payroll edge cases: payday-based rates and age limits, break placement,
 * overtime base, DST, interrupted jaksot, pay table versions and KTA.
 * Expected values are computed by hand in the comments.
 */
import { describe, expect, it } from 'vitest';
import { calculatePayslip, jaksoThresholdReductions, type CalculatePayslipInput } from '../../engine/calculator';
import { calculateOvertime } from '../../engine/overtime';
import { payTableChangeDates, resolveBaseRate } from '../../engine/payTableResolver';
import { allocateBonuses, splitShift, ShiftError } from '../../engine/shiftSplitter';
import { ageGroupOn, statutoryCoverage, tyelUpperAge } from '../../engine/statutoryAge';
import { getTes } from '../../engine/tes/registry';
import { parseTes } from '../../engine/tes/schema';
import { TAX_RATES_2027 } from '../../engine/taxRates';
import type { BonusRule, CalendarEntry, Payslip, TesSchema, UserProfile } from '../../engine/types';

const kaupan = getTes('kaupan-tes-2026')!;

function profile(p: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'u1',
    tesId: 'fixture',
    jobTitleId: 'hourly',
    experienceYears: 0,
    region: 'PKS',
    employmentType: 'HOURLY',
    workingTimeModel: 'GENERAL',
    ageGroup: '18_TO_64',
    ...p,
  };
}

const evening: BonusRule = {
  id: 'evening',
  nameKey: 'bonus.evening',
  daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
  startTime: '18:00',
  endTime: '24:00',
  type: 'FIXED_EUR',
  valueByRegion: { PKS: 4 },
  appliesOnPublicHoliday: true,
};

// 20 €/h, evening 18–24 4 €/h every day.
function fixtureTes(over: Partial<TesSchema> = {}): TesSchema {
  return {
    id: 'fixture',
    name: { fi: 'Fixture', en: 'Fixture' },
    union: 'X',
    validFrom: '2026-01-01',
    validTo: '2027-12-31',
    standardWeeklyHours: 40,
    monthlyToHourlyDivisor: 160,
    sundayMultiplier: 1,
    regions: ['PKS'],
    vaativuustasot: [
      {
        id: 'H',
        label: { fi: 'H', en: 'H' },
        jobTitles: [{ id: 'hourly', fi: 'h', en: 'h' }],
        unit: 'HOURLY',
        tiers: [{ minYears: 0, ratesByRegion: { PKS: 20 } }],
      },
    ],
    bonusRules: [evening],
    overtime: {
      dailyThresholdHours: 8,
      dailyFirstTierHours: 2,
      dailyFirstTierMultiplier: 0.5,
      dailySecondTierMultiplier: 1,
      weeklyThresholdHours: 40,
      weeklyMultiplier: 0.5,
      period2wThresholdHours: 80,
    },
    ...over,
  };
}

let seq = 0;
function shift(startIso: string, endIso: string, extra: Partial<CalendarEntry> = {}): CalendarEntry {
  return { id: `s${++seq}`, date: startIso.slice(0, 10), type: 'WORK_SHIFT', startIso, endIso, ...extra };
}
const day = (date: string, from: string, to: string, extra: Partial<CalendarEntry> = {}) =>
  shift(`${date}T${from}:00+02:00`, `${date}T${to}:00+02:00`, extra);

function calc(entries: CalendarEntry[], o: Partial<CalculatePayslipInput> & { options?: CalculatePayslipInput['options'] } = {}): Payslip {
  return calculatePayslip({
    profile: o.profile ?? profile(),
    tes: 'tes' in o ? o.tes : fixtureTes(),
    entries,
    periodStart: o.periodStart ?? '2026-11-01',
    periodEnd: o.periodEnd ?? '2026-11-30',
    options: { includeDeductions: false, ...o.options },
  });
}
const line = (p: Payslip, key: string) => p.lines.find((l) => l.key === key);
const ded = (p: Payslip, key: string) => p.deductions?.find((d) => d.key === key);

// ---------------------------------------------------------------------------
// 1.1 Payday & age limits
// ---------------------------------------------------------------------------

describe('statutory age limits', () => {
  it('TyEL upper age by birth cohort', () => {
    expect(tyelUpperAge(1957)).toBe(68);
    expect(tyelUpperAge(1958)).toBe(69);
    expect(tyelUpperAge(1961)).toBe(69);
    expect(tyelUpperAge(1962)).toBe(70);
  });

  it('TyEL starts the month after the 17th birthday', () => {
    // 17th birthday 2027-03-10.
    expect(statutoryCoverage('2010-03-10', '2027-03-31').tyel).toBe(false);
    expect(statutoryCoverage('2010-03-10', '2027-04-01').tyel).toBe(true);
  });

  it('unemployment insurance runs from the month after 18 to the month of the 65th birthday', () => {
    // Työllisyysrahasto example: turns 18 in September -> nothing in Aug, Sep; from October.
    expect(statutoryCoverage('2009-09-15', '2027-09-30').unemployment).toBe(false);
    expect(statutoryCoverage('2009-09-15', '2027-10-01').unemployment).toBe(true);
    // 65th birthday 2027-05-20: May still paid, June not.
    expect(statutoryCoverage('1962-05-20', '2027-05-31').unemployment).toBe(true);
    expect(statutoryCoverage('1962-05-20', '2027-06-01').unemployment).toBe(false);
  });

  it('TyEL ends after the month the upper age is reached', () => {
    // Born 1962 -> 70. 70th birthday 2032-02-03.
    expect(statutoryCoverage('1962-02-03', '2032-02-29').tyel).toBe(true);
    expect(statutoryCoverage('1962-02-03', '2032-03-01').tyel).toBe(false);
  });

  it('maps to age groups', () => {
    expect(ageGroupOn('2011-01-01', '2027-06-15')).toBe('UNDER_17'); // 16
    expect(ageGroupOn('2010-01-01', '2027-06-15')).toBe('UNDER_18'); // 17
    expect(ageGroupOn('1990-01-01', '2027-06-15')).toBe('18_TO_64');
    expect(ageGroupOn('1960-01-01', '2027-06-15')).toBe('65_PLUS'); // 67, limit 69
    expect(ageGroupOn('1955-01-01', '2027-06-15')).toBe('OVER_TYEL_AGE'); // 72
  });

  it('rejects invalid dates', () => {
    expect(() => statutoryCoverage('2010-02-30', '2027-01-01')).toThrow();
  });
});

describe('2027 rate table', () => {
  it('has the confirmed 2027 figures', () => {
    expect(TAX_RATES_2027.tyelEmployee['18_TO_64']).toBe(0.073);
    expect(TAX_RATES_2027.unemploymentEmployee['18_TO_64']).toBe(0.0074);
    expect(TAX_RATES_2027.tyelMonthlyThreshold).toBe(74.27);
  });
});

describe('deductions follow the payment date', () => {
  // Mon 2026-12-28 08–16: 8 h * 20 = 160.00 gross.
  const entries = [day('2026-12-28', '08:00', '16:00')];
  const opts = { periodStart: '2026-12-16', periodEnd: '2026-12-31' };

  it('a December shift paid on 2027-01-15 uses 2027 rates', () => {
    const p = calc(entries, { ...opts, options: { includeDeductions: true, paymentDate: '2027-01-15' } });
    expect(p.grossPay).toBe(160);
    expect(ded(p, 'unemployment')).toMatchObject({ rate: 0.0074, amount: 1.18 }); // 160 * 0.0074 = 1.184
    expect(ded(p, 'tyel')).toMatchObject({ rate: 0.073, amount: 11.68 });
  });

  it('without a payment date the period end (2026) decides', () => {
    const p = calc(entries, { ...opts, options: { includeDeductions: true } });
    expect(ded(p, 'unemployment')).toMatchObject({ rate: 0.0089, amount: 1.42 }); // 160 * 0.0089 = 1.424
  });

  it('a 16-year-old pays no TyEL and no unemployment insurance', () => {
    const p = calc(entries, { ...opts, profile: profile({ birthDate: '2010-06-01' }), options: { includeDeductions: true, paymentDate: '2027-01-15' } });
    expect(ded(p, 'tyel')?.amount ?? 0).toBe(0);
    expect(ded(p, 'unemployment')?.amount ?? 0).toBe(0);
  });

  it('birth date overrides the age group on the payment date', () => {
    // Born 2009-11-20: 17 on the 2027-01-15 payday (18 only on 2027-11-20) -> TyEL, no unemployment.
    const p = calc(entries, { ...opts, profile: profile({ birthDate: '2009-11-20', ageGroup: '18_TO_64' }), options: { includeDeductions: true, paymentDate: '2027-01-15' } });
    expect(ded(p, 'tyel')?.amount).toBe(11.68);
    expect(ded(p, 'unemployment')).toBeUndefined();
  });

  it('warns about an invalid birth date and keeps the age group', () => {
    const p = calc(entries, { ...opts, profile: profile({ birthDate: 'x' }), options: { includeDeductions: true } });
    expect(p.warnings.map((w) => w.code)).toContain('invalidBirthDate');
    expect(ded(p, 'unemployment')?.amount).toBe(1.42);
  });
});

// ---------------------------------------------------------------------------
// 1.2 Tax card income limit
// ---------------------------------------------------------------------------

describe('tax card income limit across a period', () => {
  it('splits withholding at the limit', () => {
    // gross 160; limit 1000, earned 900 -> 100 at 20 % + 60 at 40 % = 20 + 24 = 44.00
    const p = calc([day('2026-11-02', '08:00', '16:00')], {
      profile: profile({ taxCard: { baseRate: 0.2, additionalRate: 0.4, annualIncomeLimit: 1000 } }),
      options: { includeDeductions: true, incomeEarnedBeforePeriod: 900 },
    });
    expect(ded(p, 'withholding')?.amount).toBe(44);
  });
});

// ---------------------------------------------------------------------------
// 1.3 Bonus stacking, break placement, DST
// ---------------------------------------------------------------------------

describe('Sunday and overtime do not compound', () => {
  it('Sunday pay is on the base rate, overtime premium on the base rate', () => {
    // Sun 2026-11-08 08–18 = 10 h. base 200; Sunday 10 * 20 = 200; daily OT 2 h @ 10 = 20.
    const p = calc([day('2026-11-08', '08:00', '18:00')], { tes: fixtureTes({ bonusRules: [] }) });
    expect(line(p, 'sunday')!.amount).toBe(200);
    expect(line(p, 'overtime.50')).toMatchObject({ quantity: 2, rate: 10, amount: 20 });
    expect(p.grossPay).toBe(420);
  });
});

describe('bonuses in the overtime base', () => {
  // Mon 2026-11-02 12–22 = 10 h; evening 18–22 = 4 h * 4 = 16.
  const entries = [day('2026-11-02', '12:00', '22:00')];

  it('by default the premium uses the base hourly rate', () => {
    const p = calc(entries);
    expect(line(p, 'overtime.50')).toMatchObject({ quantity: 2, rate: 10, amount: 20 });
  });

  it('includeInOvertimeBase adds the average bonus per hour to the base', () => {
    // average evening per worked hour = 16 / 10 = 1.6 €/h; premium (20 + 1.6) * 0.5 = 10.80; 2 h = 21.60
    const p = calc(entries, { tes: fixtureTes({ bonusRules: [{ ...evening, includeInOvertimeBase: true }] }) });
    expect(line(p, 'overtime.50')).toMatchObject({ quantity: 2, rate: 10.8, amount: 21.6 });
  });

  it('the TES schema accepts the flag', () => {
    expect(() => parseTes(fixtureTes({ bonusRules: [{ ...evening, includeInOvertimeBase: true }] }))).not.toThrow();
  });
});

describe('unpaid break placement', () => {
  // Mon 14:00–22:00 with 30 min break. Evening 18–24.
  const base = (extra: Partial<CalendarEntry>) => day('2026-11-02', '14:00', '22:00', { unpaidBreakMinutes: 30, ...extra });

  it('AUTO keeps the full 4 h evening bonus', () => {
    const p = calc([base({})]);
    expect(line(p, 'bonus.evening')).toMatchObject({ quantity: 4, amount: 16 });
    expect(p.workedMinutes).toBe(450);
  });

  it('END places the break at 21:30–22:00, inside the evening window', () => {
    const p = calc([base({ breakPlacement: 'END' })]);
    expect(line(p, 'bonus.evening')).toMatchObject({ quantity: 3.5, amount: 14 });
    expect(p.workedMinutes).toBe(450);
  });

  it('MIDDLE centres the break at 17:45–18:15', () => {
    const p = calc([base({ breakPlacement: 'MIDDLE' })]);
    expect(line(p, 'bonus.evening')).toMatchObject({ quantity: 3.75, amount: 15 });
  });

  it('START is outside the window', () => {
    const p = calc([base({ breakPlacement: 'START' })]);
    expect(line(p, 'bonus.evening')!.quantity).toBe(4);
  });

  it('AT takes an explicit start time', () => {
    const p = calc([base({ breakPlacement: 'AT', breakStartTime: '19:00' })]);
    expect(line(p, 'bonus.evening')!.quantity).toBe(3.5);
  });

  it('AT on a night shift finds the break after midnight', () => {
    // Mon 20:00 -> Tue 04:00 with a break at 02:00–02:30: Tue segment loses 30 min.
    const e = shift('2026-11-02T20:00:00+02:00', '2026-11-03T04:00:00+02:00', { unpaidBreakMinutes: 30, breakPlacement: 'AT', breakStartTime: '02:00' });
    const segs = splitShift(e);
    expect(segs.map((s) => s.minutes)).toEqual([240, 210]);
  });

  it('a break outside the shift is reported', () => {
    const p = calc([base({ breakPlacement: 'AT', breakStartTime: '23:00' })]);
    expect(p.warnings.map((w) => w.code)).toContain('breakOutsideShift');
    expect(() => splitShift(base({ breakPlacement: 'AT', breakStartTime: '23:00' }))).toThrow(ShiftError);
  });
});

describe('DST regression (Europe/Helsinki)', () => {
  const night: BonusRule = { ...evening, id: 'night', nameKey: 'bonus.night', startTime: '22:00', endTime: '06:00', valueByRegion: { PKS: 5 } };

  it('spring forward 2027-03-28: 22–06 is 7.0 h, all of it night bonus', () => {
    const e = shift('2027-03-27T22:00:00+02:00', '2027-03-28T06:00:00+03:00');
    const segs = splitShift(e);
    expect(segs.reduce((a, s) => a + s.minutes, 0)).toBe(420);
    const alloc = allocateBonuses(segs, [night], 'PKS', 20);
    expect(alloc.reduce((a, x) => a + x.minutes, 0)).toBe(420);
  });

  it('fall back 2027-10-31: 22–06 is 9.0 h; the repeated 03–04 hour earns night bonus and overtime', () => {
    // Sat 2027-10-30 22:00+03 -> Sun 06:00+02 = 540 min.
    const e = shift('2027-10-30T22:00:00+03:00', '2027-10-31T06:00:00+02:00');
    const segs = splitShift(e);
    expect(segs.reduce((a, s) => a + s.minutes, 0)).toBe(540);
    const alloc = allocateBonuses(segs, [night], 'PKS', 20);
    expect(alloc.reduce((a, x) => a + x.minutes, 0)).toBe(540); // 9 h * 5 €/h
    expect(alloc.reduce((a, x) => a + x.amount, 0)).toBe(45);
    const p = calc([e], { tes: fixtureTes({ bonusRules: [night] }), periodStart: '2027-10-01', periodEnd: '2027-10-31' });
    expect(line(p, 'bonus.night')).toMatchObject({ quantity: 9, amount: 45 });
    expect(line(p, 'overtime.50')).toMatchObject({ quantity: 1, amount: 10 });
  });
});

// ---------------------------------------------------------------------------
// 1.4 Interrupted jaksot
// ---------------------------------------------------------------------------

describe('keskeytynyt jakso', () => {
  // 2-week jakso from Mon 2026-11-02, threshold 80 h. Nine 8 h days = 72 h, no OT.
  const workDays = ['02', '03', '04', '05', '06', '09', '10', '11', '12'].map((d) => day(`2026-11-${d}`, '08:00', '16:00'));
  const jakso = { profile: profile({ workingTimeModel: 'PERIOD_2W' }), options: { periodAnchorDate: '2026-11-02' } };

  it('no absence: 72 h under 80 h is no overtime', () => {
    const p = calc(workDays, jakso);
    expect(line(p, 'overtime.50')).toBeUndefined();
  });

  it('an unplanned sick day takes its rostered hours off the threshold', () => {
    // Sick Fri 13th rostered 10 h -> threshold 70 h; 72 h worked -> 2 h OT @ 10 = 20.
    const sick: CalendarEntry = { id: 'sick', date: '2026-11-13', type: 'SICK_LEAVE', paidHoursOverride: 10 };
    const p = calc([...workDays, sick], { ...jakso, tes: fixtureTes({ sickLeave: undefined }) });
    expect(line(p, 'overtime.50')).toMatchObject({ quantity: 2, amount: 20 });
  });

  it('a planned annual-leave day takes the TES weekday hours off the threshold', () => {
    // Planned: 40 / 5 = 8 h -> threshold 72 h; 72 h worked -> no OT.
    const leave: CalendarEntry = { id: 'l', date: '2026-11-13', type: 'ANNUAL_LEAVE', paidHoursOverride: 10 };
    const p = calc([...workDays, leave], jakso);
    expect(line(p, 'overtime.50')).toBeUndefined();
    // The same day marked unplanned takes its 10 rostered hours off -> threshold 70 -> 2 h OT.
    const p2 = calc([...workDays, { ...leave, absencePlanning: 'UNPLANNED' }], jakso);
    expect(line(p2, 'overtime.50')!.quantity).toBe(2);
  });

  it('planned absences on weekends and public holidays take nothing off', () => {
    const r = jaksoThresholdReductions(
      [
        { id: 'a', date: '2026-11-07', type: 'ANNUAL_LEAVE' }, // Saturday
        { id: 'b', date: '2026-12-25', type: 'ANNUAL_LEAVE' }, // Christmas Day (Fri)
        { id: 'c', date: '2026-11-09', type: 'ANNUAL_LEAVE' }, // Monday
      ],
      fixtureTes({ overtime: { ...fixtureTes().overtime, periodPlannedAbsenceHoursPerWeekday: 7.5 } }),
    );
    expect(r).toEqual({ '2026-11-09': 450 });
  });

  it('the overtime engine never goes below a zero threshold', () => {
    const ot = calculateOvertime({
      workedMinutesByDate: { '2026-11-02': 60 },
      rules: fixtureTes().overtime,
      model: 'PERIOD_2W',
      periodAnchorDate: '2026-11-02',
      thresholdReductionMinutesByDate: { '2026-11-03': 100 * 60 },
    });
    expect(ot.tier50Minutes).toBe(60);
  });
});

// ---------------------------------------------------------------------------
// 1.5 Pay table versions & KTA
// ---------------------------------------------------------------------------

describe('pay table slices', () => {
  // Pay rise to 22 €/h from 2026-11-16.
  const tes = fixtureTes({
    payTables: [
      {
        validFrom: '2026-11-16',
        validTo: '2027-12-31',
        vaativuustasot: [{ ...fixtureTes().vaativuustasot[0], tiers: [{ minYears: 0, ratesByRegion: { PKS: 22 } }] }],
      },
    ],
  });

  it('validates', () => {
    expect(() => parseTes(tes)).not.toThrow();
    const bad = { ...tes, payTables: [...tes.payTables!, { ...tes.payTables![0], validFrom: '2027-01-01' }] };
    expect(() => parseTes(bad)).toThrow(/overlaps/);
    const unknown = { ...tes, payTables: [{ ...tes.payTables![0], vaativuustasot: [{ ...tes.vaativuustasot[0], id: 'Z' }] }] };
    expect(() => parseTes(unknown)).toThrow(/not in the main pay table/);
  });

  it('resolves the rate on a date', () => {
    expect(resolveBaseRate(profile(), tes, '2026-11-15').hourlyRate).toBe(20);
    expect(resolveBaseRate(profile(), tes, '2026-11-16').hourlyRate).toBe(22);
    expect(resolveBaseRate(profile(), tes).hourlyRate).toBe(20);
    expect(payTableChangeDates(tes, '2026-11-01', '2026-11-30')).toEqual(['2026-11-16']);
    expect(payTableChangeDates(tes, '2026-12-01', '2026-12-31')).toEqual([]);
  });

  it('prices each shift with the table active on its date', () => {
    // 8 h @ 20 + 8 h @ 22 = 160 + 176 = 336.
    const p = calc([day('2026-11-10', '08:00', '16:00'), day('2026-11-17', '08:00', '16:00')], { tes });
    expect(line(p, 'base')).toMatchObject({ quantity: 16, amount: 336 });
    expect(line(p, 'base')!.rate).toBeUndefined();
    expect(p.grossPay).toBe(336);
    expect(p.warnings.map((w) => w.code)).toContain('payTableChanged');
  });

  it('a period inside one slice has a single rate', () => {
    const p = calc([day('2026-12-01', '08:00', '16:00')], { tes, periodStart: '2026-12-01', periodEnd: '2026-12-31' });
    expect(line(p, 'base')).toMatchObject({ rate: 22, amount: 176 });
  });

  it('a whole-month MONTHLY salary is not reported as prorated', () => {
    const monthly = fixtureTes({
      vaativuustasot: [{ id: 'M', label: { fi: 'M', en: 'M' }, jobTitles: [{ id: 'm', fi: 'm', en: 'm' }], unit: 'MONTHLY', tiers: [{ minYears: 0, ratesByRegion: { PKS: 3000 } }] }],
      payTables: [{ validFrom: '2026-11-16', validTo: '2027-12-31', vaativuustasot: [{ id: 'M', label: { fi: 'M', en: 'M' }, jobTitles: [], unit: 'MONTHLY', tiers: [{ minYears: 0, ratesByRegion: { PKS: 3300 } }] }] }],
    });
    const p = calc([], { tes: monthly, profile: profile({ jobTitleId: 'm', employmentType: 'MONTHLY' }) });
    // 3000 * 15/30 + 3300 * 15/30 = 1500 + 1650 = 3150
    expect(line(p, 'base')).toMatchObject({ quantity: 1, amount: 3150 });
    expect(p.warnings.map((w) => w.code)).not.toContain('monthlySalaryProrated');
  });
});

describe('KTA override', () => {
  it('profile.ktaHourlyRate prices holiday and sick pay', () => {
    const leave: CalendarEntry = { id: 'l', date: '2026-11-02', type: 'ANNUAL_LEAVE', paidHoursOverride: 8 };
    const p = calc([leave], { profile: profile({ ktaHourlyRate: 23.5 }) });
    expect(line(p, 'holiday')).toMatchObject({ rate: 23.5, amount: 188 });
    expect(p.warnings.map((w) => w.code)).not.toContain('holidayPayEstimated');
  });

  it('the KTA works with a real TES too', () => {
    const leave: CalendarEntry = { id: 'l', date: '2026-11-02', type: 'ANNUAL_LEAVE', paidHoursOverride: 7.5 };
    const p = calculatePayslip({
      profile: profile({ tesId: 'kaupan-tes-2026', jobTitleId: 'myyja', ktaHourlyRate: 16 }),
      tes: kaupan,
      entries: [leave],
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
      options: { includeDeductions: false },
    });
    expect(line(p, 'holiday')!.amount).toBe(120);
  });
});

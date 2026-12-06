import { describe, it, expect } from 'vitest';
import { calculatePayslip, monthsBetween, type CalculatePayslipInput } from '../../engine/calculator';
import { getTes } from '../../engine/tes/registry';
import { parseTes } from '../../engine/tes/schema';
import soteLegacy from '../fixtures/sote-legacy.json';
import type { CalendarEntry, CalendarEntryType, Payslip, TesSchema, UserProfile } from '../../engine/types';

// All expected values below are computed by hand from the TES tables, not by
// calling the engine. Money is rounded half-up to cents per line.

const kaupan = getTes('kaupan-tes-2026')!;
// Engine fixture: the pre-2026-10 SOTE data (single level per group, 2830.32 €/month nurse).
// The bundled file now holds the tasopalkka tables; these hand-computed cases keep the old
// figures, with validity widened so the warning list stays focused on what each test checks.
const sote = { ...parseTes(soteLegacy), validTo: '2027-12-31' };

// Kaupan, pay group B (myyjä), 0 years, PKS -> 13.66 €/h.
// Bonuses PKS: evening 4.18 €/h (Mon–Fri, Sun 18–24), night 6.28 €/h (Mon–Sat 00–06),
// Saturday 5.46 €/h (Sat 13–24).
function profile(p: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'u1',
    tesId: 'kaupan-tes-2026',
    jobTitleId: 'myyja',
    experienceYears: 0,
    region: 'PKS',
    employmentType: 'HOURLY',
    workingTimeModel: 'GENERAL',
    ageGroup: '18_TO_64',
    ...p,
  };
}

// SOTE nurse (sairaanhoitaja), S3TAT, 0 years: 2830.32 €/month, divisor 163
// -> hourly 2830.32 / 163 = 17.3639… -> 17.36 €/h.
const nurse = (p: Partial<UserProfile> = {}) =>
  profile({ tesId: 'sote-tes-2026', jobTitleId: 'sairaanhoitaja', employmentType: 'MONTHLY', ...p });

let seq = 0;
function shift(startIso: string, endIso: string, extra: Partial<CalendarEntry> = {}): CalendarEntry {
  return { id: `s${++seq}`, date: startIso.slice(0, 10), type: 'WORK_SHIFT', startIso, endIso, ...extra };
}

function absence(type: CalendarEntryType, date: string, extra: Partial<CalendarEntry> = {}): CalendarEntry {
  return { id: `a${++seq}`, date, type, ...extra };
}

/** Consecutive daily absences from `from`, `count` days, each with paidHoursOverride `h`. */
function absenceRun(type: CalendarEntryType, from: string, count: number, h: number): CalendarEntry[] {
  const out: CalendarEntry[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  for (let i = 0; i < count; i++) {
    out.push(absence(type, d.toISOString().slice(0, 10), { id: `${type}-${i}`, paidHoursOverride: h }));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

interface CalcOpts {
  profile?: UserProfile;
  tes?: TesSchema | undefined;
  periodStart?: string;
  periodEnd?: string;
  options?: CalculatePayslipInput['options'];
}

function calc(entries: CalendarEntry[], o: CalcOpts = {}): Payslip {
  return calculatePayslip({
    profile: o.profile ?? profile(),
    tes: 'tes' in o ? o.tes : kaupan,
    entries,
    periodStart: o.periodStart ?? '2026-11-01',
    periodEnd: o.periodEnd ?? '2026-11-30',
    options: { includeDeductions: false, ...o.options },
  });
}

const line = (p: Payslip, key: string) => p.lines.find((l) => l.key === key);
const codes = (p: Payslip) => p.warnings.map((w) => w.code);

// Small hand-made TES: 20 €/h hourly, 3200 €/month monthly (/160 = 20 €/h).
function fixtureTes(over: Partial<TesSchema> = {}): TesSchema {
  return {
    id: 'fixture',
    name: { fi: 'Fixture', en: 'Fixture' },
    union: 'X',
    validFrom: '2026-01-01',
    validTo: '2026-12-31',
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
      {
        id: 'M',
        label: { fi: 'M', en: 'M' },
        jobTitles: [{ id: 'monthly', fi: 'm', en: 'm' }],
        unit: 'MONTHLY',
        tiers: [{ minYears: 0, ratesByRegion: { PKS: 3200 } }],
      },
    ],
    bonusRules: [],
    overtime: {
      dailyThresholdHours: 8,
      dailyFirstTierHours: 2,
      dailyFirstTierMultiplier: 0.5,
      dailySecondTierMultiplier: 1,
      weeklyThresholdHours: 40,
      weeklyMultiplier: 0.5,
    },
    ...over,
  };
}
const fixtureHourly = (p: Partial<UserProfile> = {}) => profile({ tesId: 'fixture', jobTitleId: 'hourly', ...p });
const fixtureMonthly = (p: Partial<UserProfile> = {}) =>
  profile({ tesId: 'fixture', jobTitleId: 'monthly', employmentType: 'MONTHLY', ...p });

// Mon 2026-11-02 .. Fri 2026-11-06 day shift helper (winter time, +02:00).
const day = (date: string, from: string, to: string, extra: Partial<CalendarEntry> = {}) =>
  shift(`${date}T${from}:00+02:00`, `${date}T${to}:00+02:00`, extra);

describe('monthsBetween', () => {
  it.each([
    ['2026-01-15', '2026-02-14', 0],
    ['2026-01-15', '2026-02-15', 1],
    ['2026-10-25', '2026-11-01', 0],
    ['2026-07-15', '2026-11-01', 3],
    ['2025-11-30', '2026-11-01', 11],
    ['2025-11-01', '2026-11-01', 12],
    ['2026-11-01', '2026-10-01', 0], // negative clamps to 0
  ])('%s -> %s = %i', (a, b, n) => expect(monthsBetween(a, b)).toBe(n));
});

describe('calculatePayslip: input validation', () => {
  it('throws when periodEnd < periodStart', () => {
    expect(() => calc([], { periodStart: '2026-11-30', periodEnd: '2026-11-01' })).toThrow(/before periodStart/);
  });

  it('empty period: no lines, zero gross', () => {
    const p = calc([]);
    expect(p.lines).toEqual([]);
    expect(p.grossPay).toBe(0);
    expect(p.workedMinutes).toBe(0);
    expect(p.warnings).toEqual([]);
    expect(p.baseRate.hourlyRate).toBe(13.66);
  });
});

describe('calculatePayslip: HOURLY work shifts (Kaupan)', () => {
  it('simple weekday shift with unpaid break', () => {
    // Mon 08:00–16:00, 30 min break -> 450 min = 7.5 h; 7.5 * 13.66 = 102.45
    const p = calc([day('2026-11-02', '08:00', '16:00', { unpaidBreakMinutes: 30 })]);
    expect(p.lines).toEqual([
      { key: 'base', labelKey: 'payslip.base', category: 'BASE', quantity: 7.5, unit: 'h', rate: 13.66, amount: 102.45 },
    ]);
    expect(p.workedMinutes).toBe(450);
    expect(p.grossPay).toBe(102.45);
    expect(p.warnings).toEqual([]);
    expect(p.deductions).toBeUndefined();
  });

  it('evening bonus Mon 14–22', () => {
    // base 8 * 13.66 = 109.28; evening 18–22 = 4 h * 4.18 = 16.72; total 126.00
    const p = calc([day('2026-11-02', '14:00', '22:00')]);
    expect(line(p, 'base')!.amount).toBe(109.28);
    expect(line(p, 'bonus.evening')).toEqual({
      key: 'bonus.evening',
      labelKey: 'bonus.evening',
      category: 'BONUS',
      quantity: 4,
      unit: 'h',
      rate: 4.18,
      amount: 16.72,
    });
    expect(p.grossPay).toBe(126);
    expect(line(p, 'overtime.50')).toBeUndefined(); // exactly 8 h
  });

  it('MUU_SUOMI region uses regional rate and bonus', () => {
    // 13.13 * 8 = 105.04; evening 4 h * 4.00 = 16.00; total 121.04
    const p = calc([day('2026-11-02', '14:00', '22:00')], { profile: profile({ region: 'MUU_SUOMI' }) });
    expect(line(p, 'base')!.amount).toBe(105.04);
    expect(line(p, 'bonus.evening')!.amount).toBe(16);
    expect(p.grossPay).toBe(121.04);
  });

  it('unpaid break is taken outside the bonus window and keeps the full evening bonus', () => {
    // Mon 14–22, 60 min break: net 420 min. The break fits in 14–18, so the evening bonus keeps 4 h.
    // base 7 * 13.66 = 95.62; evening 4 * 4.18 = 16.72; total 112.34
    const p = calc([day('2026-11-02', '14:00', '22:00', { unpaidBreakMinutes: 60 })]);
    expect(line(p, 'base')!.amount).toBe(95.62);
    expect(line(p, 'bonus.evening')).toMatchObject({ quantity: 4, amount: 16.72 });
    expect(p.grossPay).toBe(112.34);
  });

  it('weekday night shift Mon 22 -> Tue 06: evening + night', () => {
    // base 8 h = 109.28; evening Mon 22–24 2 h * 4.18 = 8.36; night Tue 00–06 6 h * 6.28 = 37.68
    // total 155.32
    const p = calc([shift('2026-11-02T22:00:00+02:00', '2026-11-03T06:00:00+02:00')]);
    expect(line(p, 'bonus.evening')).toMatchObject({ quantity: 2, rate: 4.18, amount: 8.36 });
    expect(line(p, 'bonus.night')).toMatchObject({ quantity: 6, rate: 6.28, amount: 37.68 });
    expect(p.grossPay).toBe(155.32);
  });

  it('Saturday bonus Sat 10–18', () => {
    // base 109.28; Saturday 13–18 = 5 h * 5.46 = 27.30; no evening bonus on Saturday; total 136.58
    const p = calc([day('2026-11-07', '10:00', '18:00')]);
    expect(line(p, 'bonus.saturday')).toMatchObject({ quantity: 5, rate: 5.46, amount: 27.3 });
    expect(line(p, 'bonus.evening')).toBeUndefined();
    expect(p.grossPay).toBe(136.58);
  });

  it('bonus line keeps rate when aggregated over days with the same rate', () => {
    // Mon + Tue 14–22: evening 2 * 4 h * 4.18 = 33.44; base 16 h * 13.66 = 218.56
    const p = calc([day('2026-11-02', '14:00', '22:00'), day('2026-11-03', '14:00', '22:00')]);
    expect(line(p, 'bonus.evening')).toMatchObject({ quantity: 8, rate: 4.18, amount: 33.44 });
    expect(p.grossPay).toBe(252);
  });

  it('Sunday compensation +100 % plus Sunday evening bonus', () => {
    // Sun 2026-11-08 12–20: base 109.28; Sunday 8 h * 13.66 = 109.28; evening 18–20 2 h * 4.18 = 8.36
    // total 226.92
    const p = calc([day('2026-11-08', '12:00', '20:00')]);
    expect(line(p, 'sunday')).toEqual({
      key: 'sunday',
      labelKey: 'payslip.sunday',
      category: 'SUNDAY',
      quantity: 8,
      unit: 'h',
      rate: 13.66,
      amount: 109.28,
    });
    expect(line(p, 'bonus.evening')!.amount).toBe(8.36);
    expect(p.grossPay).toBe(226.92);
  });

  it('Independence Day 2026-12-06 (Sunday + holiday) is compensated once', () => {
    // 08–16: base 109.28 + Sunday 109.28 = 218.56, no bonuses
    const p = calc([day('2026-12-06', '08:00', '16:00')], { periodStart: '2026-12-01', periodEnd: '2026-12-31' });
    expect(line(p, 'sunday')).toMatchObject({ quantity: 8, amount: 109.28 });
    expect(p.lines.filter((l) => l.category === 'BONUS')).toEqual([]);
    expect(p.grossPay).toBe(218.56);
  });

  it('Christmas Day 2026-12-25 (Friday holiday): Sunday compensation + evening bonus', () => {
    // 14–22: base 109.28; Sunday comp 8 h * 13.66 = 109.28; evening 4 h * 4.18 = 16.72; total 235.28
    const p = calc([day('2026-12-25', '14:00', '22:00')], { periodStart: '2026-12-01', periodEnd: '2026-12-31' });
    expect(line(p, 'sunday')!.amount).toBe(109.28);
    expect(line(p, 'bonus.evening')!.amount).toBe(16.72);
    expect(p.grossPay).toBe(235.28);
  });

  it('Saturday -> Sunday night shift crossing midnight', () => {
    // Sat 20:00 -> Sun 04:00 (8 h). Sat 20–24: Saturday bonus 4 h * 5.46 = 21.84.
    // Sun 00–04: no night bonus (Mon–Sat only), Sunday comp 4 h * 13.66 = 54.64.
    // base 8 * 13.66 = 109.28; total 185.76
    const p = calc([shift('2026-11-07T20:00:00+02:00', '2026-11-08T04:00:00+02:00')]);
    expect(line(p, 'bonus.saturday')).toMatchObject({ quantity: 4, amount: 21.84 });
    expect(line(p, 'bonus.night')).toBeUndefined();
    expect(line(p, 'bonus.evening')).toBeUndefined();
    expect(line(p, 'sunday')).toMatchObject({ quantity: 4, amount: 54.64 });
    expect(p.grossPay).toBe(185.76);
  });

  it('DST spring forward 2026-03-29: 22–06 night shift is 7 h', () => {
    // Sat 22:00+02 (20:00Z) -> Sun 06:00+03 (03:00Z) = 420 min.
    // Sat 22–24 120 min: Saturday 2 h * 5.46 = 10.92. Sun 00–06 local = 300 min: Sunday 5 h * 13.66 = 68.30.
    // base 7 * 13.66 = 95.62; total 174.84
    const p = calc([shift('2026-03-28T22:00:00+02:00', '2026-03-29T06:00:00+03:00')], {
      periodStart: '2026-03-01',
      periodEnd: '2026-03-31',
    });
    expect(p.workedMinutes).toBe(420);
    expect(line(p, 'base')).toMatchObject({ quantity: 7, amount: 95.62 });
    expect(line(p, 'bonus.saturday')!.amount).toBe(10.92);
    expect(line(p, 'sunday')).toMatchObject({ quantity: 5, amount: 68.3 });
    expect(p.grossPay).toBe(174.84);
  });

  it('DST fall back 2026-10-25: 22–06 night shift is 9 h with 1 h daily overtime', () => {
    // Sat 22:00+03 (19:00Z) -> Sun 06:00+02 (04:00Z) = 540 min.
    // Sat 22–24: Saturday 2 h * 5.46 = 10.92. Sun 00–06 local = 420 min: Sunday 7 h * 13.66 = 95.62.
    // base 9 * 13.66 = 122.94. Daily OT (shift start date) 540 - 480 = 60 min @ 13.66 * 0.5 = 6.83.
    // total 122.94 + 10.92 + 95.62 + 6.83 = 236.31
    const p = calc([shift('2026-10-24T22:00:00+03:00', '2026-10-25T06:00:00+02:00')], {
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
    });
    expect(p.workedMinutes).toBe(540);
    expect(line(p, 'sunday')).toMatchObject({ quantity: 7, amount: 95.62 });
    expect(line(p, 'overtime.50')).toMatchObject({ quantity: 1, rate: 6.83, amount: 6.83 });
    expect(p.grossPay).toBe(236.31);
  });

  it('personal and responsibility bonuses are separate lines; Sunday comp uses the full hourly rate', () => {
    // effective 13.66 + 1.00 + 0.50 = 15.16 €/h.
    // Mon 08–16: base 8 * 13.66 = 109.28; personal 8 * 1.00 = 8.00; responsibility 8 * 0.50 = 4.00
    // Sun 08–16: same three lines again + Sunday 8 * 15.16 = 121.28
    const p = calc([day('2026-11-02', '08:00', '16:00'), day('2026-11-08', '08:00', '16:00')], {
      profile: profile({ personalBonusEur: 1, responsibilityBonusEur: 0.5 }),
    });
    expect(line(p, 'base')).toMatchObject({ quantity: 16, rate: 13.66, amount: 218.56 });
    expect(line(p, 'personalBonus')).toEqual({
      key: 'personalBonus',
      labelKey: 'payslip.personalBonus',
      category: 'PERSONAL',
      quantity: 16,
      unit: 'h',
      rate: 1,
      amount: 16,
    });
    expect(line(p, 'responsibilityBonus')).toMatchObject({ category: 'PERSONAL', quantity: 16, rate: 0.5, amount: 8 });
    expect(line(p, 'sunday')).toMatchObject({ rate: 15.16, amount: 121.28 });
    // 218.56 + 16 + 8 + 121.28 = 363.84
    expect(p.grossPay).toBe(363.84);
  });

  it('manual override replaces the TES rate; percentage-free Kaupan bonuses unchanged', () => {
    // override 15.00: Mon 14–22 base 8 * 15 = 120; evening 4 * 4.18 = 16.72; total 136.72
    const p = calc([day('2026-11-02', '14:00', '22:00')], { profile: profile({ manualBaseRateOverride: 15 }) });
    expect(p.baseRate.source).toBe('OVERRIDE');
    expect(p.baseRate.tesMinimum).toBe(13.66);
    expect(line(p, 'base')).toMatchObject({ rate: 15, amount: 120 });
    expect(p.grossPay).toBe(136.72);
  });

  it('custom profile without TES: override, default overtime, Sunday +100 %, default lomaraha 50 %', () => {
    // 20 €/h. Sun 08–18 = 10 h: base 200; Sunday 10 * 20 = 200; default daily OT 2 h @ 10 = 20.
    // Annual leave 8 h * 20 = 160; lomaraha 50 % = 80. total 660
    const p = calc([day('2026-11-08', '08:00', '18:00'), absence('ANNUAL_LEAVE', '2026-11-09', { paidHoursOverride: 8 })], {
      tes: undefined,
      profile: profile({ tesId: 'custom', jobTitleId: undefined, manualBaseRateOverride: 20 }),
      options: { averageHourlyEarnings: 20, estimateLomaraha: true },
    });
    expect(p.lines.map((l) => [l.key, l.amount])).toEqual([
      ['base', 200],
      ['sunday', 200],
      ['overtime.50', 20],
      ['holiday', 160],
      ['holidayBonus', 80],
    ]);
    expect(p.grossPay).toBe(660);
  });
});

describe('calculatePayslip: overtime', () => {
  it('daily overtime 50 % / 100 %', () => {
    // Mon 06–18 = 12 h: OT 4 h -> 2 h @ +50 % (6.83) = 13.66, 2 h @ +100 % (13.66) = 27.32
    // base 12 * 13.66 = 163.92; total 204.90
    const p = calc([day('2026-11-02', '06:00', '18:00')]);
    expect(line(p, 'overtime.50')).toEqual({
      key: 'overtime.50',
      labelKey: 'payslip.overtime.50',
      category: 'OVERTIME',
      quantity: 2,
      unit: 'h',
      rate: 6.83,
      amount: 13.66,
    });
    expect(line(p, 'overtime.100')).toMatchObject({ quantity: 2, rate: 13.66, amount: 27.32 });
    expect(p.grossPay).toBe(204.9);
  });

  it('two shifts on the same start date are summed for daily overtime', () => {
    // Mon 06–12 and 13–18 = 11 h -> OT 3 h: 2 h @ 6.83 = 13.66, 1 h @ 13.66 = 13.66
    const p = calc([day('2026-11-02', '13:00', '18:00'), day('2026-11-02', '06:00', '12:00')]);
    expect(line(p, 'overtime.50')!.amount).toBe(13.66);
    expect(line(p, 'overtime.100')).toMatchObject({ quantity: 1, amount: 13.66 });
    expect(p.warnings).toEqual([]);
  });

  it('weekly overtime over 40 h', () => {
    // Mon–Fri 08–16 (40 h) + Sat 08–12 (4 h) = 44 h, no daily OT -> weekly 4 h @ 6.83 = 27.32
    // base 44 * 13.66 = 601.04; Saturday bonus window 13–24 not reached; total 628.36
    const entries = ['02', '03', '04', '05', '06'].map((d) => day(`2026-11-${d}`, '08:00', '16:00'));
    entries.push(day('2026-11-07', '08:00', '12:00'));
    const p = calc(entries);
    expect(line(p, 'overtime.50')).toMatchObject({ quantity: 4, rate: 6.83, amount: 27.32 });
    expect(line(p, 'overtime.100')).toBeUndefined();
    expect(line(p, 'bonus.saturday')).toBeUndefined();
    expect(p.grossPay).toBe(628.36);
  });

  it('weekly overtime is priced at weeklyMultiplier when it differs from the daily first tier', () => {
    // Fixture 20 €/h, weeklyMultiplier 0.25. Mon 08–18 (10 h) + Tue–Fri 8 h + Sat 4 h = 46 h.
    // Daily OT Mon 2 h @ +50 % = 2 * 10 = 20. Regular 46 - 2 = 44 h -> weekly 4 h @ +25 % = 4 * 5 = 20.
    // overtime.50 line: 6 h, mixed rate (omitted), 40.00. base 46 * 20 = 920. total 960
    const tes = fixtureTes({ overtime: { ...fixtureTes().overtime, weeklyMultiplier: 0.25 } });
    const entries = [day('2026-11-02', '08:00', '18:00')];
    for (const d of ['03', '04', '05', '06']) entries.push(day(`2026-11-${d}`, '08:00', '16:00'));
    entries.push(day('2026-11-07', '08:00', '12:00'));
    const p = calc(entries, { tes, profile: fixtureHourly() });
    const ot = line(p, 'overtime.50')!;
    expect(ot.quantity).toBe(6);
    expect(ot.rate).toBeUndefined();
    expect(ot.amount).toBe(40);
    expect(p.grossPay).toBe(960);
  });

  it('weekly-only overtime at a different weeklyMultiplier keeps a single rate', () => {
    // Mon–Fri 8 h + Sat 4 h = 44 h -> weekly 4 h @ 20 * 0.25 = 5 €/h = 20.00
    const tes = fixtureTes({ overtime: { ...fixtureTes().overtime, weeklyMultiplier: 0.25 } });
    const entries = ['02', '03', '04', '05', '06'].map((d) => day(`2026-11-${d}`, '08:00', '16:00'));
    entries.push(day('2026-11-07', '08:00', '12:00'));
    const p = calc(entries, { tes, profile: fixtureHourly() });
    expect(line(p, 'overtime.50')).toMatchObject({ quantity: 4, rate: 5, amount: 20 });
  });

  it('PERIOD_3W (jaksotyö) on SOTE, MONTHLY: overtime pays base + premium', () => {
    // 15 weekdays 07–16 (9 h, no bonus windows) in one 3-week period anchored 2026-11-02 = 135 h.
    // Threshold 114.75 h -> over 20.25 h: 12 h @ +50 %, 8.25 h @ +100 %. No daily OT in period work.
    // Monthly: OT50 rate 17.36 * 1.5 = 26.04 -> 12 * 26.04 = 312.48
    //          OT100 rate 17.36 * 2 = 34.72 -> 8.25 * 34.72 = 286.44
    // base 2830.32; total 3429.24
    const entries: CalendarEntry[] = [];
    for (const w of [2, 9, 16]) {
      for (let i = 0; i < 5; i++) {
        const d = `2026-11-${String(w + i).padStart(2, '0')}`;
        entries.push(day(d, '07:00', '16:00'));
      }
    }
    const p = calc(entries, {
      tes: sote,
      profile: nurse({ workingTimeModel: 'PERIOD_3W' }),
      options: { periodAnchorDate: '2026-11-02' },
    });
    expect(p.baseRate.hourlyRate).toBe(17.36);
    expect(p.workedMinutes).toBe(8100);
    expect(line(p, 'base')).toEqual({
      key: 'base',
      labelKey: 'payslip.base',
      category: 'BASE',
      quantity: 1,
      unit: 'month',
      rate: 2830.32,
      amount: 2830.32,
    });
    expect(line(p, 'overtime.50')).toMatchObject({ quantity: 12, rate: 26.04, amount: 312.48 });
    expect(line(p, 'overtime.100')).toMatchObject({ quantity: 8.25, rate: 34.72, amount: 286.44 });
    expect(p.lines.filter((l) => l.category === 'BONUS')).toEqual([]);
    expect(p.grossPay).toBe(3429.24);
  });

  it('PERIOD_3W with TES lacking period fields uses statutory defaults (120 h, 18 h, +50 %/+100 %)', () => {
    // Fixture hourly 20 €/h; 14 weekdays 08–18 = 140 h; anchor = periodStart 2026-11-02.
    // over 20 h: 18 h @ 10 = 180 (Työaikalaki § 20: first 18 h of a 3-week jakso);
    // 2 h @ 20 = 40. base 140 * 20 = 2800. total 3020
    const entries: CalendarEntry[] = [];
    for (const d of [2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 16, 17, 18, 19]) {
      entries.push(day(`2026-11-${String(d).padStart(2, '0')}`, '08:00', '18:00'));
    }
    const p = calc(entries, {
      tes: fixtureTes(),
      profile: fixtureHourly({ workingTimeModel: 'PERIOD_3W' }),
      periodStart: '2026-11-02',
      periodEnd: '2026-11-22',
    });
    expect(line(p, 'overtime.50')).toMatchObject({ quantity: 18, rate: 10, amount: 180 });
    expect(line(p, 'overtime.100')).toMatchObject({ quantity: 2, rate: 20, amount: 40 });
    expect(p.grossPay).toBe(3020);
  });
});

describe('calculatePayslip: TES validity', () => {
  it('warns when the pay period is not fully inside the TES validity', () => {
    const tes = fixtureTes({ validFrom: '2026-11-15', validTo: '2027-04-30' });
    const p = calc([], { tes, profile: fixtureHourly() });
    expect(codes(p)).toContain('tesNotValid');
    const ok = calc([], { tes, profile: fixtureHourly(), periodStart: '2026-12-01', periodEnd: '2026-12-31' });
    expect(codes(ok)).not.toContain('tesNotValid');
  });
});

describe('calculatePayslip: overtime across pay period boundaries', () => {
  // Fixture 20 €/h. Week Mon 2026-11-30 – Sun 2026-12-06: Mon–Sat 7.5 h = 45 h -> weekly OT 5 h @ +50 %.
  const week = () =>
    ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((d) =>
      day(d, '08:00', '15:30'),
    );
  const opts = (periodStart: string, periodEnd: string): CalcOpts => ({
    tes: fixtureTes(),
    profile: fixtureHourly(),
    periodStart,
    periodEnd,
  });

  it('weekly overtime of a straddling week is paid in the period containing its Sunday', () => {
    const dec = calc(week(), opts('2026-12-01', '2026-12-31'));
    expect(dec.workedMinutes).toBe(5 * 450);
    expect(line(dec, 'overtime.50')).toMatchObject({ quantity: 5, rate: 10, amount: 50 });
    const nov = calc(week(), opts('2026-11-01', '2026-11-30'));
    expect(nov.workedMinutes).toBe(450);
    expect(line(nov, 'overtime.50')).toBeUndefined();
  });

  it('a week whose Sunday falls after the period is deferred, even without later entries', () => {
    // Half-month 1–15.11: week 9–15.11 ends on the 15th (paid), week 16–22.11 not in period.
    const entries = ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14'].map((d) =>
      day(d, '08:00', '15:30'),
    );
    expect(line(calc(entries, opts('2026-11-01', '2026-11-15')), 'overtime.50')).toMatchObject({ quantity: 5 });
    expect(line(calc(entries, opts('2026-11-01', '2026-11-13')), 'overtime.50')).toBeUndefined();
  });

  it('daily overtime of a shift outside the period is not paid again', () => {
    const entries = [day('2026-11-30', '06:00', '18:00'), day('2026-12-01', '08:00', '16:00')];
    const dec = calc(entries, opts('2026-12-01', '2026-12-31'));
    expect(line(dec, 'overtime.50')).toBeUndefined();
    expect(line(dec, 'overtime.100')).toBeUndefined();
  });

  it('jaksotyö overtime belongs to the pay period containing the jakso end, counting earlier shifts', () => {
    // PERIOD_3W anchored 2026-11-02 (jakso 2.–22.11.), 14 weekdays × 10 h = 140 h -> 20 h over.
    // Two-week pay periods 2.–15.11. and 16.–29.11.: all OT is paid in the second one.
    const entries: CalendarEntry[] = [];
    for (const d of [2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 16, 17, 18, 19]) {
      entries.push(day(`2026-11-${String(d).padStart(2, '0')}`, '08:00', '18:00'));
    }
    const o = (ps: string, pe: string): CalcOpts => ({
      ...opts(ps, pe),
      profile: fixtureHourly({ workingTimeModel: 'PERIOD_3W' }),
      options: { periodAnchorDate: '2026-11-02' },
    });
    const first = calc(entries, o('2026-11-02', '2026-11-15'));
    expect(line(first, 'overtime.50')).toBeUndefined();
    const second = calc(entries, o('2026-11-16', '2026-11-29'));
    expect(second.workedMinutes).toBe(4 * 600);
    expect(line(second, 'overtime.50')).toMatchObject({ quantity: 18, amount: 180 });
    expect(line(second, 'overtime.100')).toMatchObject({ quantity: 2, amount: 40 });
  });
});

describe('calculatePayslip: bonus aggregation (fixture rules)', () => {
  const rule = (id: string, dow: number, value: number) => ({
    id,
    nameKey: 'bonus.day',
    daysOfWeek: [dow],
    startTime: '00:00',
    endTime: '24:00',
    type: 'FIXED_EUR' as const,
    valueByRegion: { PKS: value },
    appliesOnPublicHoliday: false,
  });

  it('same nameKey, different rates -> rate omitted, amounts summed', () => {
    // Mon 08–12 4 h * 2 = 8; Tue 08–12 4 h * 3 = 12 -> 20
    const tes = fixtureTes({ bonusRules: [rule('mon', 1, 2), rule('tue', 2, 3)] });
    const p = calc([day('2026-11-02', '08:00', '12:00'), day('2026-11-03', '08:00', '12:00')], {
      tes,
      profile: fixtureHourly(),
    });
    expect(line(p, 'bonus.day')).toMatchObject({ quantity: 8, amount: 20 });
    expect(line(p, 'bonus.day')!.rate).toBeUndefined();
  });

  it('same nameKey, same rate -> rate kept', () => {
    const tes = fixtureTes({ bonusRules: [rule('mon', 1, 2), rule('tue', 2, 2)] });
    const p = calc([day('2026-11-02', '08:00', '12:00'), day('2026-11-03', '08:00', '12:00')], {
      tes,
      profile: fixtureHourly(),
    });
    expect(line(p, 'bonus.day')).toMatchObject({ quantity: 8, rate: 2, amount: 16 });
  });

  it('sundayMultiplier 0 -> no Sunday line', () => {
    const p = calc([day('2026-11-08', '08:00', '16:00')], { tes: fixtureTes({ sundayMultiplier: 0 }), profile: fixtureHourly() });
    expect(line(p, 'sunday')).toBeUndefined();
    expect(p.grossPay).toBe(160);
  });
});

describe('calculatePayslip: MONTHLY employee (SOTE)', () => {
  it('base + personal + responsibility monthly lines; worked hours add nothing', () => {
    // effective 2830.32 + 100 + 50 = 2980.32; Mon 07–15 (no bonus) adds nothing
    const p = calc([day('2026-11-02', '07:00', '15:00')], {
      tes: sote,
      profile: nurse({ personalBonusEur: 100, responsibilityBonusEur: 50 }),
    });
    expect(p.lines).toEqual([
      { key: 'base', labelKey: 'payslip.base', category: 'BASE', quantity: 1, unit: 'month', rate: 2830.32, amount: 2830.32 },
      { key: 'personalBonus', labelKey: 'payslip.personalBonus', category: 'PERSONAL', quantity: 1, unit: 'month', rate: 100, amount: 100 },
      { key: 'responsibilityBonus', labelKey: 'payslip.responsibilityBonus', category: 'PERSONAL', quantity: 1, unit: 'month', rate: 50, amount: 50 },
    ]);
    expect(p.workedMinutes).toBe(480);
    expect(p.grossPay).toBe(2980.32);
  });

  it('monthly base is paid even with no shifts', () => {
    const p = calc([], { tes: sote, profile: nurse() });
    expect(p.grossPay).toBe(2830.32);
  });

  it('percentage evening bonus on monthly hourly rate', () => {
    // Mon 14–22: evening 18–22 4 h * (0.15 * 17.36 = 2.604) = 10.416 -> 10.42; the
    // Basis column shows the hourly bonus rounded to cents (2.60).
    const p = calc([day('2026-11-02', '14:00', '22:00')], { tes: sote, profile: nurse() });
    expect(line(p, 'bonus.evening')).toMatchObject({ quantity: 4, rate: 2.6, amount: 10.42 });
    expect(p.grossPay).toBe(2840.74);
  });

  it('night bonus from two SOTE rules aggregates into one line; daily OT base + premium', () => {
    // Mon 22:00 -> Tue 07:00 = 9 h. night-late Mon 22–24: 2 h * 6.944 = 13.888 -> 13.89
    // night-early Tue 00–07: 7 h * 6.944 = 48.608 -> 48.61; line 9 h, 62.50
    // daily OT 1 h @ 17.36 * 1.5 = 26.04. total 2830.32 + 62.50 + 26.04 = 2918.86
    const p = calc([shift('2026-11-02T22:00:00+02:00', '2026-11-03T07:00:00+02:00')], { tes: sote, profile: nurse() });
    expect(line(p, 'bonus.night')).toMatchObject({ quantity: 9, amount: 62.5 });
    expect(line(p, 'overtime.50')).toMatchObject({ quantity: 1, rate: 26.04, amount: 26.04 });
    expect(p.grossPay).toBe(2918.86);
  });

  it('a bonus split over two rules with the same name is capped at the paid minutes', () => {
    // 22:00–06:00 with a 30 min break = 7.5 paid h: night-late 2 h + night-early 6 h would be 8 h.
    const p = calc([shift('2026-11-02T22:00:00+02:00', '2026-11-03T06:00:00+02:00', { unpaidBreakMinutes: 30 })], { tes: sote, profile: nurse() });
    expect(line(p, 'bonus.night')).toMatchObject({ quantity: 7.5 });
  });

  it('unpaid leave is deducted at the hourly rate', () => {
    // 8 h * 17.36 = 138.88 -> 2830.32 - 138.88 = 2691.44
    const p = calc([absence('UNPAID_LEAVE', '2026-11-02', { paidHoursOverride: 8 })], { tes: sote, profile: nurse() });
    expect(line(p, 'unpaidLeave')).toEqual({
      key: 'unpaidLeave',
      labelKey: 'payslip.unpaidLeave',
      category: 'BASE',
      quantity: 8,
      unit: 'h',
      rate: 17.36,
      amount: -138.88,
    });
    expect(p.grossPay).toBe(2691.44);
  });

  it('paid sick days within the limit cause no deduction', () => {
    const p = calc([absence('SICK_LEAVE', '2026-11-02', { paidHoursOverride: 8 })], {
      tes: sote,
      profile: nurse({ employmentStartDate: '2020-01-01' }),
    });
    expect(line(p, 'sick')).toBeUndefined();
    expect(p.grossPay).toBe(2830.32);
  });

  it('sick with waiting day (employment < 1 month): day 1 deducted fully, later days 50 %', () => {
    // start 2026-10-25, period 2026-11-01 -> 0 months -> waiting rule.
    // Nov 2 (waiting) 8 h * 17.36 = 138.88; Nov 3–4 16 h * 8.68 = 138.88; deduction 277.76
    // gross 2830.32 - 277.76 = 2552.56
    const p = calc(absenceRun('SICK_LEAVE', '2026-11-02', 3, 8), {
      tes: sote,
      profile: nurse({ employmentStartDate: '2026-10-25' }),
    });
    expect(line(p, 'sick')).toEqual({ key: 'sick', labelKey: 'payslip.sick', category: 'SICK', quantity: 24, unit: 'h', amount: -277.76 });
    expect(p.grossPay).toBe(2552.56);
    expect(p.warnings).toEqual([
      { code: 'waitingDay', messageKey: 'warning.waitingDay', entryId: 'SICK_LEAVE-0', date: '2026-11-02' },
    ]);
  });

  it('sick days over the full-pay limit are deducted (fixture: 2 days)', () => {
    // fixture monthly 3200 (20 €/h), employment 10 months -> 2 full-pay days.
    // Nov 2–4, 8 h each: Nov 4 unpaid -> 8 * 20 = 160 -> 3040
    const tes = fixtureTes({
      sickLeave: {
        fullPayDaysByEmploymentMonths: [
          { minMonths: 0, days: 0 },
          { minMonths: 1, days: 2 },
        ],
        waitingDayIfEmploymentUnderMonths: 1,
      },
    });
    const p = calc(absenceRun('SICK_LEAVE', '2026-11-02', 3, 8), {
      tes,
      profile: fixtureMonthly({ employmentStartDate: '2026-01-01' }),
    });
    expect(line(p, 'sick')!.amount).toBe(-160);
    expect(p.grossPay).toBe(3040);
    expect(codes(p)).toEqual(['sickPayLimitExceeded']);
    expect(p.warnings[0].date).toBe('2026-11-04');
  });

  it('annual leave adds no line; lomaraha on estimated holiday pay', () => {
    // holiday pay 8 * 17.36 = 138.88; lomaraha 50 % = 69.44; total 2899.76
    const p = calc([absence('ANNUAL_LEAVE', '2026-11-02', { paidHoursOverride: 8 })], {
      tes: sote,
      profile: nurse(),
      options: { estimateLomaraha: true },
    });
    expect(line(p, 'holiday')).toBeUndefined();
    expect(line(p, 'holidayBonus')).toEqual({
      key: 'holidayBonus',
      labelKey: 'payslip.holidayBonus',
      category: 'HOLIDAY_BONUS',
      rate: 0.5,
      amount: 69.44,
    });
    expect(p.grossPay).toBe(2899.76);
    expect(p.warnings).toEqual([]);
  });

  it('monthly sick entry without hours warns and deducts nothing for it', () => {
    // long employment -> full pay; Nov 2 has no hours -> missingShiftTimes; Nov 3 paid -> no deduction
    const p = calc(
      [absence('SICK_LEAVE', '2026-11-02'), absence('SICK_LEAVE', '2026-11-03', { paidHoursOverride: 8 })],
      { tes: sote, profile: nurse({ employmentStartDate: '2020-01-01' }) },
    );
    expect(codes(p)).toEqual(['missingShiftTimes']);
    expect(p.grossPay).toBe(2830.32);
  });

  it('paid absence adds no line for monthly', () => {
    const p = calc([absence('PAID_ABSENCE', '2026-11-02', { paidHoursOverride: 8 })], { tes: sote, profile: nurse() });
    expect(p.lines.map((l) => l.key)).toEqual(['base']);
  });
});

describe('calculatePayslip: sick leave (HOURLY, Kaupan)', () => {
  it('waiting day: first day unpaid, later days 50 %', () => {
    // start 2026-10-20, period 2026-11-01 -> 0 months. Nov 2 waiting; Nov 3–4 15 h * 6.83 = 102.45
    const p = calc(absenceRun('SICK_LEAVE', '2026-11-02', 3, 7.5), {
      profile: profile({ employmentStartDate: '2026-10-20' }),
    });
    expect(line(p, 'sick')).toEqual({
      key: 'sick',
      labelKey: 'payslip.sick',
      category: 'SICK',
      quantity: 15,
      unit: 'h',
      amount: 102.45,
    });
    expect(codes(p)).toEqual(['waitingDay']);
  });

  it('only the waiting day -> no sick line', () => {
    const p = calc(absenceRun('SICK_LEAVE', '2026-11-02', 1, 7.5), {
      profile: profile({ employmentStartDate: '2026-10-20' }),
    });
    expect(line(p, 'sick')).toBeUndefined();
    expect(p.grossPay).toBe(0);
  });

  it('a working day between sick days starts a new sick run with a new waiting day', () => {
    // Nov 2 (waiting), Nov 3 (50 %: 7.5 * 6.83 = 51.225 -> 51.23), Nov 4 worked, Nov 5 (new run: waiting)
    const entries = [
      ...absenceRun('SICK_LEAVE', '2026-11-02', 2, 7.5),
      shift('2026-11-04T08:00:00+02:00', '2026-11-04T12:00:00+02:00'),
      absence('SICK_LEAVE', '2026-11-05', { paidHoursOverride: 7.5 }),
    ];
    const p = calc(entries, { profile: profile({ employmentStartDate: '2026-10-20' }) });
    expect(line(p, 'sick')).toMatchObject({ quantity: 7.5, amount: 51.23 });
    expect(codes(p)).toEqual(['waitingDay', 'waitingDay']);
  });

  it('days off between sick days (a weekend) continue the same sick run', () => {
    // Fri Nov 6 (waiting), weekend not logged, Mon Nov 9 and Tue Nov 10 at 50 %: 15 h * 6.83 = 102.45
    const entries = [
      absence('SICK_LEAVE', '2026-11-06', { paidHoursOverride: 7.5 }),
      ...absenceRun('SICK_LEAVE', '2026-11-09', 2, 7.5),
    ];
    const p = calc(entries, { profile: profile({ employmentStartDate: '2026-10-20' }) });
    expect(line(p, 'sick')).toMatchObject({ quantity: 15, amount: 102.45 });
    expect(codes(p)).toEqual(['waitingDay']);
  });

  it('a gap of more than 4 days off starts a new sick run', () => {
    const entries = [absence('SICK_LEAVE', '2026-11-02', { paidHoursOverride: 7.5 }), absence('SICK_LEAVE', '2026-11-08', { paidHoursOverride: 7.5 })];
    const p = calc(entries, { profile: profile({ employmentStartDate: '2026-10-20' }) });
    expect(line(p, 'sick')).toBeUndefined();
    expect(codes(p)).toEqual(['waitingDay', 'waitingDay']);
  });

  it('full-pay days are calendar days from the onset, also when only working days are logged', () => {
    // start 2026-09-15 -> 1 month -> 10 days: onset Mon Nov 2, paid through Wed Nov 11.
    // Logged Mon–Fri Nov 2–6 and Nov 9–13: Nov 2–6, 9–11 paid = 8 days * 7.5 h = 60 h * 13.66 = 819.60
    const entries = [...absenceRun('SICK_LEAVE', '2026-11-02', 5, 7.5), ...absenceRun('SICK_LEAVE', '2026-11-09', 5, 7.5)];
    const p = calc(entries, { profile: profile({ employmentStartDate: '2026-09-15' }) });
    expect(line(p, 'sick')).toMatchObject({ quantity: 60, amount: 819.6 });
    expect(p.warnings.map((w) => w.date)).toEqual(['2026-11-12', '2026-11-13']);
  });

  it('sick days before the period continue the run but are not paid in this period', () => {
    // Run from Oct 26 (1 month -> 10 days through Nov 4). Period Nov: Nov 1–4 paid (30 h), Nov 5 over the limit.
    const entries = absenceRun('SICK_LEAVE', '2026-10-26', 11, 7.5);
    const p = calc(entries, { profile: profile({ employmentStartDate: '2026-09-15' }) });
    expect(line(p, 'sick')).toMatchObject({ quantity: 30 });
    expect(p.warnings.map((w) => `${w.code} ${w.date}`)).toEqual(['sickPayLimitExceeded 2026-11-05']);
  });

  it('50 % pay ends after the 9th arkipäivä following onset (TSL 2:11)', () => {
    // Onset Mon Nov 2. Arkipäivät after: 3,4,5,6,7(Sat),9,10,11,12 -> half pay through Nov 12.
    // Daily entries Nov 2–14: Nov 2 waiting; Nov 3–12 = 10 days * 7.5 h = 75 h * 6.83 = 512.25;
    // Nov 13, 14 unpaid.
    const p = calc(absenceRun('SICK_LEAVE', '2026-11-02', 13, 7.5), {
      profile: profile({ employmentStartDate: '2026-10-20' }),
    });
    expect(line(p, 'sick')).toMatchObject({ quantity: 75, amount: 512.25 });
    expect(codes(p)).toEqual(['waitingDay', 'sickPayLimitExceeded', 'sickPayLimitExceeded']);
    expect(p.warnings.slice(1).map((w) => w.date)).toEqual(['2026-11-13', '2026-11-14']);
  });

  it('9 arkipäivä window skips weekday public holidays (Epiphany 2027-01-06)', () => {
    // Onset Mon 2027-01-04 (start 2026-12-20, period Jan 2027 -> 0 months).
    // After: 5,(6 Wed holiday),7,8,9 Sat,(10 Sun),11,12,13,14,15 -> through Jan 15.
    // Entries Jan 4–16: Jan 5–15 = 11 days half; Jan 16 unpaid. 11 * 7.5 = 82.5 h * 6.83 = 563.475 -> 563.48
    const p = calc(absenceRun('SICK_LEAVE', '2027-01-04', 13, 7.5), {
      profile: profile({ employmentStartDate: '2026-12-20' }),
      periodStart: '2027-01-01',
      periodEnd: '2027-01-31',
    });
    expect(line(p, 'sick')).toMatchObject({ quantity: 82.5, amount: 563.48 });
    expect(p.warnings.filter((w) => w.code === 'sickPayLimitExceeded').map((w) => w.date)).toEqual(['2027-01-16']);
  });

  it('full pay: paidHoursOverride wins over start/end; start/end minus break; missing times warn', () => {
    // start 2026-07-15 -> 3 months -> 28 full-pay days.
    // Nov 2 08–16 with 30 min break = 7.5 h; Nov 3 override 6 h (times ignored); Nov 4 no times -> warning.
    // 13.5 h * 13.66 = 184.41
    const entries = [
      absence('SICK_LEAVE', '2026-11-02', { startIso: '2026-11-02T08:00:00+02:00', endIso: '2026-11-02T16:00:00+02:00', unpaidBreakMinutes: 30 }),
      absence('SICK_LEAVE', '2026-11-03', { paidHoursOverride: 6, startIso: '2026-11-03T08:00:00+02:00', endIso: '2026-11-03T16:00:00+02:00' }),
      absence('SICK_LEAVE', '2026-11-04', { id: 'nosick' }),
    ];
    const p = calc(entries, { profile: profile({ employmentStartDate: '2026-07-15' }) });
    expect(line(p, 'sick')).toEqual({
      key: 'sick',
      labelKey: 'payslip.sick',
      category: 'SICK',
      quantity: 13.5,
      unit: 'h',
      rate: 13.66,
      amount: 184.41,
    });
    expect(p.warnings).toEqual([
      { code: 'missingShiftTimes', messageKey: 'warning.missingShiftTimes', entryId: 'nosick', date: '2026-11-04' },
    ]);
  });

  it('end before start counts as missing times', () => {
    const p = calc([
      absence('SICK_LEAVE', '2026-11-02', { startIso: '2026-11-02T16:00:00+02:00', endIso: '2026-11-02T08:00:00+02:00' }),
    ]);
    expect(codes(p)).toEqual(['missingShiftTimes']);
    expect(line(p, 'sick')).toBeUndefined();
  });

  it('full-pay limit exceeded (1–3 months: 10 days)', () => {
    // start 2026-09-15 -> 1 month -> 10 days. 11 daily entries * 7.5 h: 10 paid = 75 h * 13.66 = 1024.50
    const p = calc(absenceRun('SICK_LEAVE', '2026-11-02', 11, 7.5), {
      profile: profile({ employmentStartDate: '2026-09-15' }),
    });
    expect(line(p, 'sick')).toMatchObject({ quantity: 75, amount: 1024.5 });
    expect(codes(p)).toEqual(['sickPayLimitExceeded']);
    expect(p.warnings[0].date).toBe('2026-11-12');
  });

  it('uses averageHourlyEarnings (KTA) when given; no employment date -> unlimited', () => {
    // 8 h * 15.00 = 120.00
    const p = calc([absence('SICK_LEAVE', '2026-11-02', { paidHoursOverride: 8 })], {
      options: { averageHourlyEarnings: 15 },
    });
    expect(line(p, 'sick')).toMatchObject({ rate: 15, amount: 120 });
  });

  it('no matching full-pay tier -> statutory minimum: full pay to the 9th arkipäivä (TSL 2:11)', () => {
    const tes = fixtureTes({
      sickLeave: { fullPayDaysByEmploymentMonths: [{ minMonths: 6, days: 5 }], waitingDayIfEmploymentUnderMonths: 0 },
    });
    // Onset Mon Nov 2, 2 months employed: paid through Thu Nov 12; Nov 13 is not paid.
    const p = calc(absenceRun('SICK_LEAVE', '2026-11-02', 12, 8), {
      tes,
      profile: fixtureHourly({ employmentStartDate: '2026-09-01' }),
    });
    expect(line(p, 'sick')).toMatchObject({ quantity: 88, rate: 20, amount: 1760 });
    expect(codes(p)).toEqual(['sickPayLimitExceeded']);
    expect(p.warnings[0].date).toBe('2026-11-13');
  });
});

describe('calculatePayslip: annual leave, paid absence, unpaid leave (HOURLY)', () => {
  const leave = () => absenceRun('ANNUAL_LEAVE', '2026-11-02', 2, 7.5);

  it('annual leave without KTA: base rate + holidayPayEstimated warning', () => {
    // 15 h * 13.66 = 204.90
    const p = calc(leave());
    expect(line(p, 'holiday')).toEqual({
      key: 'holiday',
      labelKey: 'payslip.holiday',
      category: 'HOLIDAY',
      quantity: 15,
      unit: 'h',
      rate: 13.66,
      amount: 204.9,
    });
    expect(codes(p)).toEqual(['holidayPayEstimated']);
    expect(line(p, 'holidayBonus')).toBeUndefined();
  });

  it('annual leave with KTA and lomaraha', () => {
    // 15 h * 16.20 = 243.00; lomaraha 243 * 0.5 = 121.50; total 364.50
    const p = calc(leave(), { options: { averageHourlyEarnings: 16.2, estimateLomaraha: true } });
    expect(line(p, 'holiday')).toMatchObject({ rate: 16.2, amount: 243 });
    expect(line(p, 'holidayBonus')).toMatchObject({ rate: 0.5, amount: 121.5 });
    expect(p.grossPay).toBe(364.5);
    expect(p.warnings).toEqual([]);
  });

  it('annual leave without hours warns', () => {
    const p = calc([absence('ANNUAL_LEAVE', '2026-11-02')]);
    expect(codes(p)).toEqual(['missingShiftTimes']);
    expect(p.lines).toEqual([]);
  });

  it('paid absence from start/end at the base rate', () => {
    // 08:00–15:30 = 7.5 h * 13.66 = 102.45
    const p = calc([
      absence('PAID_ABSENCE', '2026-11-02', { startIso: '2026-11-02T08:00:00+02:00', endIso: '2026-11-02T15:30:00+02:00' }),
    ]);
    expect(line(p, 'paidAbsence')).toEqual({
      key: 'paidAbsence',
      labelKey: 'payslip.paidAbsence',
      category: 'PAID_ABSENCE',
      quantity: 7.5,
      unit: 'h',
      rate: 13.66,
      amount: 102.45,
    });
  });

  it('unpaid leave for hourly pays 0 € and adds no line', () => {
    const p = calc([absence('UNPAID_LEAVE', '2026-11-02', { paidHoursOverride: 8 })]);
    expect(p.lines).toEqual([]);
    expect(p.grossPay).toBe(0);
  });
});

describe('calculatePayslip: entry filtering and warnings', () => {
  it('entries outside the period are ignored; a night shift starting on the last day counts fully', () => {
    // Oct 31 and Dec 1 ignored. Mon Nov 30 22:00 -> Tue Dec 1 06:00:
    // base 109.28 + evening 2 h * 4.18 = 8.36 + night 6 h * 6.28 = 37.68 = 155.32
    const p = calc([
      day('2026-10-31', '08:00', '16:00'),
      day('2026-12-01', '08:00', '16:00'),
      absence('SICK_LEAVE', '2026-12-02', { paidHoursOverride: 8 }),
      shift('2026-11-30T22:00:00+02:00', '2026-12-01T06:00:00+02:00'),
    ]);
    expect(p.workedMinutes).toBe(480);
    expect(p.grossPay).toBe(155.32);
    expect(line(p, 'sick')).toBeUndefined();
  });

  it('overlapping shifts warn but are both paid', () => {
    // 08–16 (8 h) + 15–20 (5 h) = 13 h * 13.66 = 177.58; daily OT 5 h: 2 h @ 6.83 = 13.66, 3 h @ 13.66 = 40.98
    // evening 18–20 2 h * 4.18 = 8.36. total 240.58
    const a = day('2026-11-02', '08:00', '16:00', { id: 'A' });
    const b = day('2026-11-02', '15:00', '20:00', { id: 'B' });
    const p = calc([b, a]);
    expect(p.warnings).toEqual([
      { code: 'overlappingShifts', messageKey: 'warning.overlappingShifts', entryId: 'B', date: '2026-11-02' },
    ]);
    expect(line(p, 'base')!.amount).toBe(177.58);
    expect(p.grossPay).toBe(240.58);
  });

  it('same-date entries without times sort stably and are all counted', () => {
    // annual leave 7.5 h * 13.66 = 102.45 + paid absence 2 h * 13.66 = 27.32 -> 129.77
    const p = calc([
      absence('PAID_ABSENCE', '2026-11-02', { paidHoursOverride: 2 }),
      absence('ANNUAL_LEAVE', '2026-11-02', { paidHoursOverride: 7.5 }),
    ]);
    expect(p.grossPay).toBe(129.77);
  });

  it('adjacent shifts do not overlap', () => {
    const p = calc([day('2026-11-02', '08:00', '12:00'), day('2026-11-02', '12:00', '16:00')]);
    expect(p.warnings).toEqual([]);
  });

  it('shift longer than 24 h, end before start, and missing times are skipped with warnings', () => {
    const p = calc([
      shift('2026-11-02T08:00:00+02:00', '2026-11-03T09:00:00+02:00', { id: 'long' }),
      shift('2026-11-04T16:00:00+02:00', '2026-11-04T08:00:00+02:00', { id: 'reversed' }),
      { id: 'notimes', date: '2026-11-05', type: 'WORK_SHIFT' },
      day('2026-11-06', '08:00', '16:00'),
    ]);
    expect(p.warnings.map((w) => [w.code, w.entryId])).toEqual([
      ['shiftTooLong', 'long'],
      ['invalidShiftTimes', 'reversed'],
      ['missingShiftTimes', 'notimes'],
    ]);
    expect(p.workedMinutes).toBe(480);
    expect(p.grossPay).toBe(109.28);
  });
});

describe('calculatePayslip: deductions', () => {
  const entries = () => [day('2026-11-02', '08:00', '16:00')]; // gross 109.28

  it('with tax card -> netPay', () => {
    // withholding 109.28 * 0.20 = 21.856 -> 21.86; TyEL 7.30 % = 7.97744 -> 7.98;
    // unemployment 0.89 % = 0.972592 -> 0.97; total 30.81; net 78.47
    const p = calc(entries(), {
      profile: profile({ taxCard: { baseRate: 0.2 } }),
      options: { includeDeductions: true },
    });
    expect(p.deductions!.map((d) => [d.key, d.amount])).toEqual([
      ['withholding', 21.86],
      ['tyel', 7.98],
      ['unemployment', 0.97],
    ]);
    expect(p.totalDeductions).toBe(30.81);
    expect(p.netPay).toBe(78.47);
    expect(p.warnings).toEqual([]);
  });

  it('passes incomeEarnedBeforePeriod to the tax card income limit', () => {
    // limit 1000, earned 950 -> 50 * 0.20 = 10 + 59.28 * 0.40 = 23.712 -> 33.71
    const p = calc(entries(), {
      profile: profile({ taxCard: { baseRate: 0.2, additionalRate: 0.4, annualIncomeLimit: 1000 } }),
      options: { includeDeductions: true, incomeEarnedBeforePeriod: 950 },
    });
    expect(p.deductions![0]).toMatchObject({ key: 'withholding', amount: 33.71 });
  });

  it('deductions are on by default; without tax card -> no netPay + noTaxCard warning', () => {
    const p = calculatePayslip({
      profile: profile(),
      tes: kaupan,
      entries: entries(),
      periodStart: '2026-11-01',
      periodEnd: '2026-11-30',
    });
    // TyEL 7.98 + unemployment 0.97 = 8.95
    expect(p.totalDeductions).toBe(8.95);
    expect(p.netPay).toBeUndefined();
    expect(p.warnings).toEqual([{ code: 'noTaxCard', messageKey: 'warning.noTaxCard' }]);
  });

  it('includeDeductions: false -> no deduction fields', () => {
    const p = calc(entries(), { profile: profile({ taxCard: { baseRate: 0.2 } }) });
    expect(p.deductions).toBeUndefined();
    expect(p.totalDeductions).toBeUndefined();
    expect(p.netPay).toBeUndefined();
    expect(p.warnings).toEqual([]);
  });
});

describe('calculatePayslip: audit regressions (2026-12)', () => {
  it('TES waiting day for employment of 1–23 months is followed by full pay, not 50 % (KiPa-style)', () => {
    const tes = fixtureTes({
      sickLeave: {
        fullPayDaysByEmploymentMonths: [
          { minMonths: 0, days: 0 },
          { minMonths: 1, days: 28 },
        ],
        waitingDayIfEmploymentUnderMonths: 24,
      },
    });
    // 5 months employed: Nov 2 waiting day, Nov 3–4 full pay 16 h * 20 = 320.
    const p = calc(absenceRun('SICK_LEAVE', '2026-11-02', 3, 8), {
      tes,
      profile: fixtureHourly({ employmentStartDate: '2026-06-01' }),
    });
    expect(line(p, 'sick')).toMatchObject({ quantity: 16, rate: 20, amount: 320 });
    expect(codes(p)).toEqual(['waitingDay']);
  });

  it('counts length of employment at the sick-leave onset, not at the period start', () => {
    const tes = fixtureTes({
      sickLeave: {
        fullPayDaysByEmploymentMonths: [
          { minMonths: 0, days: 0 },
          { minMonths: 1, days: 10 },
        ],
        waitingDayIfEmploymentUnderMonths: 1,
      },
    });
    // Start Oct 10: 0 months on Nov 1, 1 month on Nov 16 -> no waiting day, full pay.
    const p = calc(absenceRun('SICK_LEAVE', '2026-11-16', 3, 8), {
      tes,
      profile: fixtureHourly({ employmentStartDate: '2026-10-10' }),
    });
    expect(line(p, 'sick')).toMatchObject({ quantity: 24, amount: 480 });
    expect(codes(p)).toEqual([]);
  });

  it('prorates a monthly salary by calendar days on periods shorter than a month', () => {
    const two = calc([], { tes: fixtureTes(), profile: fixtureMonthly(), periodStart: '2026-11-02', periodEnd: '2026-11-15' });
    expect(line(two, 'base')).toMatchObject({ quantity: 0.4667, unit: 'month', rate: 3200, amount: 1493.33 }); // 14/30
    expect(codes(two)).toEqual(['monthlySalaryProrated']);
    const half = calc([], { tes: fixtureTes(), profile: fixtureMonthly(), periodStart: '2026-11-01', periodEnd: '2026-11-15' });
    expect(half.grossPay).toBe(1600);
    const full = calc([], { tes: fixtureTes(), profile: fixtureMonthly() });
    expect(full.grossPay).toBe(3200);
    expect(codes(full)).toEqual([]);
    // Straddling two months: 4/31 + 10/31 = 14/31.
    const tes = fixtureTes({ validTo: '2027-12-31' });
    const straddle = calc([], { tes, profile: fixtureMonthly(), periodStart: '2026-12-28', periodEnd: '2027-01-10' });
    expect(straddle.grossPay).toBe(1445.16);
  });

  it('a monthly salary on an empty two-week period is not a full month', () => {
    const p = calc([], { tes: sote, profile: nurse(), periodStart: '2026-11-02', periodEnd: '2026-11-15' });
    expect(p.grossPay).toBe(1320.82); // 2830.32 * 14 / 30 = 1320.816
  });

  it('respects the profile employment type on a TES whose table is in the other unit', () => {
    const p = calc([], { tes: fixtureTes(), profile: fixtureHourly({ employmentType: 'MONTHLY' }) });
    expect(p.baseRate).toMatchObject({ unit: 'MONTHLY', tesMinimum: 3200, hourlyRate: 20 });
    expect(p.grossPay).toBe(3200);
  });

  it('uses the region fallback for bonuses, as for the pay table', () => {
    const tes = fixtureTes({
      regions: ['MUU_SUOMI'],
      vaativuustasot: [
        { id: 'H', label: { fi: 'H', en: 'H' }, jobTitles: [{ id: 'hourly', fi: 'h', en: 'h' }], unit: 'HOURLY', tiers: [{ minYears: 0, ratesByRegion: { MUU_SUOMI: 20 } }] },
      ],
      bonusRules: [
        { id: 'evening', nameKey: 'bonus.evening', daysOfWeek: [1, 2, 3, 4, 5], startTime: '18:00', endTime: '22:00', type: 'FIXED_EUR', valueByRegion: { MUU_SUOMI: 2 }, appliesOnPublicHoliday: false },
      ],
    });
    const p = calc([day('2026-11-02', '14:00', '22:00')], { tes, profile: fixtureHourly({ region: 'PKS' }) });
    expect(line(p, 'bonus.evening')).toMatchObject({ quantity: 4, rate: 2, amount: 8 });
  });

  it('accepts a 24 h wall-clock shift on the autumn DST night (25 real hours)', () => {
    const p = calc([shift('2026-10-24T12:00:00+03:00', '2026-10-25T12:00:00+02:00')], {
      periodStart: '2026-10-01',
      periodEnd: '2026-10-31',
    });
    expect(codes(p)).not.toContain('shiftTooLong');
    expect(p.workedMinutes).toBe(25 * 60);
  });

  it('takes the deduction year from the period end (payment date) and warns on unknown years', () => {
    const tes = fixtureTes({ validTo: '2027-12-31' });
    const p = calc([], {
      tes,
      profile: fixtureMonthly(),
      periodStart: '2026-12-28',
      periodEnd: '2027-01-10',
      options: { includeDeductions: true },
    });
    expect(p.deductions?.find((d) => d.key === 'unemployment')).toMatchObject({ rate: 0.0074, amount: 10.69 });
    const old = calc([], {
      tes: undefined,
      profile: profile({ tesId: 'custom', manualBaseRateOverride: 20 }),
      periodStart: '2024-11-01',
      periodEnd: '2024-11-30',
      options: { includeDeductions: true },
    });
    expect(codes(old)).toContain('taxRatesFallback');
  });
});

describe('calculatePayslip: Saturday public holidays (audit P0-5)', () => {
  it("All Saints' Day (Sat 2026-10-31): Sunday pay, no Saturday supplement on top", () => {
    const p = calc([day('2026-10-31', '13:00', '21:00')], { periodStart: '2026-10-01', periodEnd: '2026-10-31' });
    expect(line(p, 'bonus.saturday')).toBeUndefined();
    expect(line(p, 'sunday')).toMatchObject({ quantity: 8, amount: 109.28 }); // 8 h * 13.66
  });

  it('a Saturday evening paid at the Sunday rate is not doubled on a Saturday holiday (Hammaslääkärit)', () => {
    const tes = { ...getTes('hammaslaakarit-tehy-tes-2026')!, validFrom: '2026-01-01' };
    const prof = profile({ tesId: tes.id, region: 'MUU_SUOMI', jobTitleId: tes.vaativuustasot[0].jobTitles[0].id, employmentType: tes.vaativuustasot[0].unit });
    const holiday = calc([day('2026-10-31', '18:00', '22:00')], { tes, profile: prof, periodStart: '2026-10-01', periodEnd: '2026-10-31' });
    expect(line(holiday, 'bonus.saturdayEveningSundayRate')).toBeUndefined();
    expect(line(holiday, 'sunday')).toMatchObject({ quantity: 4 });
    const ordinary = calc([day('2026-10-24', '18:00', '22:00')], { tes, profile: prof, periodStart: '2026-10-01', periodEnd: '2026-10-31' });
    expect(line(ordinary, 'bonus.saturdayEveningSundayRate')).toMatchObject({ quantity: 4 });
    expect(line(ordinary, 'sunday')).toBeUndefined();
  });
});

import { describe, it, expect } from 'vitest';
import { calculateOvertime, isoWeekKey, periodFirstTierHours } from '../../engine/overtime';
import type { OvertimeRules } from '../../engine/types';

const rules: OvertimeRules = {
  dailyThresholdHours: 8,
  dailyFirstTierHours: 2,
  dailyFirstTierMultiplier: 0.5,
  dailySecondTierMultiplier: 1,
  weeklyThresholdHours: 40,
  weeklyMultiplier: 0.5,
};
const h = (n: number) => n * 60;

describe('isoWeekKey', () => {
  it.each([
    ['2026-01-01', '2026-W01'],
    ['2025-12-29', '2026-W01'],
    ['2027-01-03', '2026-W53'],
    ['2027-01-04', '2027-W01'],
    ['2026-03-29', '2026-W13'],
    ['2026-03-30', '2026-W14'],
  ])('%s -> %s', (d, k) => expect(isoWeekKey(d)).toBe(k));
  it('rejects bad dates', () => expect(() => isoWeekKey('2026/01/01')).toThrow(/Invalid date/));
});

describe('calculateOvertime GENERAL', () => {
  it('no overtime', () => {
    expect(
      calculateOvertime({ workedMinutesByDate: { '2026-03-02': h(8) }, rules, model: 'GENERAL' }),
    ).toEqual({ tier50Minutes: 0, tier100Minutes: 0, details: [] });
  });

  it('daily tiers: 9h -> 60 @50; 11.5h -> 120 @50 + 90 @100', () => {
    const r = calculateOvertime({
      workedMinutesByDate: { '2026-03-03': h(11.5), '2026-03-02': h(9) },
      rules,
      model: 'GENERAL',
    });
    expect(r.tier50Minutes).toBe(180);
    expect(r.tier100Minutes).toBe(90);
    expect(r.details).toEqual([
      { kind: 'DAILY', key: '2026-03-02', tier50Minutes: 60, tier100Minutes: 0 },
      { kind: 'DAILY', key: '2026-03-03', tier50Minutes: 120, tier100Minutes: 90 },
    ]);
  });

  it('weekly OT excludes daily OT', () => {
    // Mon-Fri 10h each = 50h; daily OT 2h*5 = 10h @50; regular 40h -> no weekly OT
    const byDate: Record<string, number> = {};
    for (const d of ['02', '03', '04', '05', '06']) byDate[`2026-03-${d}`] = h(10);
    const r = calculateOvertime({ workedMinutesByDate: byDate, rules, model: 'GENERAL' });
    expect(r.tier50Minutes).toBe(h(10));
    expect(r.tier100Minutes).toBe(0);
    expect(r.details.filter((d) => d.kind === 'WEEKLY')).toEqual([]);
  });

  it('weekly OT: 6 x 8h = 48h -> 8h weekly @50', () => {
    const byDate: Record<string, number> = {};
    for (const d of ['02', '03', '04', '05', '06', '07']) byDate[`2026-03-${d}`] = h(8);
    const r = calculateOvertime({ workedMinutesByDate: byDate, rules, model: 'GENERAL' });
    expect(r).toEqual({
      tier50Minutes: h(8),
      tier100Minutes: 0,
      details: [{ kind: 'WEEKLY', key: '2026-W10', tier50Minutes: h(8), tier100Minutes: 0 }],
    });
  });

  it('combined daily + weekly with 37.5h threshold across two weeks', () => {
    const r = calculateOvertime({
      workedMinutesByDate: {
        '2026-03-02': h(9), // daily 1h
        '2026-03-03': h(8),
        '2026-03-04': h(8),
        '2026-03-05': h(8),
        '2026-03-06': h(8), // regular 40h -> weekly 2.5h
        '2026-03-09': h(7.5),
      },
      rules: { ...rules, weeklyThresholdHours: 37.5 },
      model: 'GENERAL',
    });
    expect(r.tier50Minutes).toBe(60 + 150);
    expect(r.details).toEqual([
      { kind: 'DAILY', key: '2026-03-02', tier50Minutes: 60, tier100Minutes: 0 },
      { kind: 'WEEKLY', key: '2026-W10', tier50Minutes: 150, tier100Minutes: 0 },
    ]);
  });

  it('negative minutes are treated as zero', () => {
    const r = calculateOvertime({ workedMinutesByDate: { '2026-03-02': -30 }, rules, model: 'GENERAL' });
    expect(r.tier50Minutes).toBe(0);
  });
});

describe('calculateOvertime PERIOD', () => {
  it('2W: 90h in one period -> 10h @50 (uses defaults when thresholds missing)', () => {
    const byDate: Record<string, number> = {};
    for (let i = 1; i <= 9; i++) byDate[`2026-03-${String(i).padStart(2, '0')}`] = h(10);
    const r = calculateOvertime({ workedMinutesByDate: byDate, rules, model: 'PERIOD_2W' });
    expect(r).toEqual({
      tier50Minutes: h(10),
      tier100Minutes: 0,
      details: [{ kind: 'PERIOD', key: '2026-03-01', tier50Minutes: h(10), tier100Minutes: 0 }],
    });
  });

  it('2W: no daily OT even with long days, tiers over 12h', () => {
    const byDate: Record<string, number> = {};
    for (let i = 1; i <= 8; i++) byDate[`2026-03-${String(i).padStart(2, '0')}`] = h(12); // 96h
    const r = calculateOvertime({ workedMinutesByDate: byDate, rules, model: 'PERIOD_2W' });
    expect(r.tier50Minutes).toBe(h(12));
    expect(r.tier100Minutes).toBe(h(4));
    expect(r.details.every((d) => d.kind === 'PERIOD')).toBe(true);
  });

  it('2W: consecutive periods from explicit anchor, custom thresholds', () => {
    const r = calculateOvertime({
      workedMinutesByDate: {
        '2026-03-01': h(50), // period starting 2026-02-23 (anchor) -> 50h, no OT at 40
        '2026-03-09': h(45), // period 2026-03-09 -> 5h
        '2026-03-22': h(45), // still period 2026-03-09 -> 90 total -> 50h over
        '2026-02-20': h(41), // before anchor -> period 2026-02-09 -> 1h
      },
      rules: { ...rules, period2wThresholdHours: 40, periodFirstTierHours: 10 },
      model: 'PERIOD_2W',
      periodAnchorDate: '2026-02-23',
    });
    expect(r.details).toEqual([
      { kind: 'PERIOD', key: '2026-02-09', tier50Minutes: h(1), tier100Minutes: 0 },
      { kind: 'PERIOD', key: '2026-02-23', tier50Minutes: h(10), tier100Minutes: 0 },
      { kind: 'PERIOD', key: '2026-03-09', tier50Minutes: h(10), tier100Minutes: h(40) },
    ]);
    expect(r.tier50Minutes).toBe(h(21));
    expect(r.tier100Minutes).toBe(h(40));
  });

  it('3W: default 120h threshold; 21-day boundary', () => {
    const byDate: Record<string, number> = {};
    for (let i = 0; i < 21; i++) {
      const d = new Date(Date.UTC(2026, 2, 2 + i)).toISOString().slice(0, 10);
      byDate[d] = h(6); // 126h in period 1
    }
    byDate['2026-03-23'] = h(130); // day 21 -> period 2
    const r = calculateOvertime({ workedMinutesByDate: byDate, rules, model: 'PERIOD_3W' });
    expect(r.details).toEqual([
      { kind: 'PERIOD', key: '2026-03-02', tier50Minutes: h(6), tier100Minutes: 0 },
      { kind: 'PERIOD', key: '2026-03-23', tier50Minutes: h(10), tier100Minutes: 0 },
    ]);
  });

  it('3W: custom threshold', () => {
    const r = calculateOvertime({
      workedMinutesByDate: { '2026-03-02': h(120) },
      rules: { ...rules, period3wThresholdHours: 112.5 },
      model: 'PERIOD_3W',
    });
    expect(r.tier50Minutes).toBe(450);
  });

  it('empty input', () => {
    expect(calculateOvertime({ workedMinutesByDate: {}, rules, model: 'PERIOD_3W' })).toEqual({
      tier50Minutes: 0,
      tier100Minutes: 0,
      details: [],
    });
  });
});

describe('periodFirstTierHours (Työaikalaki § 20)', () => {
  const base = {
    dailyThresholdHours: 8,
    dailyFirstTierHours: 2,
    dailyFirstTierMultiplier: 0.5,
    dailySecondTierMultiplier: 1,
    weeklyThresholdHours: 40,
    weeklyMultiplier: 0.5,
  };
  it('defaults to 12 h for a 2-week and 18 h for a 3-week jakso', () => {
    expect(periodFirstTierHours(base, 'PERIOD_2W')).toBe(12);
    expect(periodFirstTierHours(base, 'PERIOD_3W')).toBe(18);
  });
  it('prefers the length-specific value, then the legacy shared value', () => {
    const legacy = { ...base, periodFirstTierHours: 10 };
    expect(periodFirstTierHours(legacy, 'PERIOD_2W')).toBe(10);
    const both = { ...legacy, period2wFirstTierHours: 12, period3wFirstTierHours: 18 };
    expect(periodFirstTierHours(both, 'PERIOD_2W')).toBe(12);
    expect(periodFirstTierHours(both, 'PERIOD_3W')).toBe(18);
  });
  it('pays 12 h at +50 % in a 2-week jakso of a TES that also has 3-week jaksot', () => {
    const rules = { ...base, period2wThresholdHours: 80, period3wThresholdHours: 120, period2wFirstTierHours: 12, period3wFirstTierHours: 18 };
    const byDate: Record<string, number> = {};
    for (let d = 2; d <= 13; d++) byDate[`2026-11-${String(d).padStart(2, '0')}`] = 8 * 60; // 96 h
    const r = calculateOvertime({ workedMinutesByDate: byDate, rules, model: 'PERIOD_2W', periodAnchorDate: '2026-11-02' });
    expect(r.tier50Minutes).toBe(12 * 60);
    expect(r.tier100Minutes).toBe(4 * 60);
  });
});

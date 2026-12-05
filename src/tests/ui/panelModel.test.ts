import { describe, expect, it } from 'vitest';
import { getTes } from '../../engine/tes/registry';
import type { BonusRule, CalendarEntry, Payslip, PayslipLine } from '../../engine/types';
import { verifyPayslip } from '../../engine/verification';
import {
  bonusWindowsForDate,
  checkRows,
  clipWindows,
  dayTimeline,
  deductionBasis,
  employerGross,
  legendFor,
  lineBasis,
  nextCustomKey,
  pct,
  primaryEntry,
  swatchFor,
  upsertEmployerLine,
} from '../../ui/components/PanelModel';

const units = { d: 'pv', month: 'kk' };
const rule = (id: string, nameKey: string): Pick<BonusRule, 'id' | 'nameKey'> => ({ id, nameKey });

describe('basis text', () => {
  it('formats hours × rate, months and percentages', () => {
    const l: PayslipLine = { key: 'base', labelKey: 'payslip.base', category: 'BASE', quantity: 7.5, unit: 'h', rate: 13.45, amount: 100.88 };
    expect(lineBasis(l, 'fi', units)).toBe('7,5 h × 13,45');
    expect(lineBasis(l, 'en', units)).toBe('7.5 h × 13.45');
    expect(lineBasis({ ...l, unit: 'month', quantity: 1, rate: 2000 }, 'fi', units)).toBe('1 kk');
    expect(lineBasis({ key: 'holidayBonus', labelKey: 'x', category: 'HOLIDAY_BONUS', rate: 0.5, amount: 10 }, 'fi', units)).toBe('50 %');
    expect(lineBasis({ key: 'sick', labelKey: 'x', category: 'SICK', amount: -10 }, 'fi', units)).toBe('');
    expect(deductionBasis({ key: 'withholding', labelKey: 'x', rate: 0.185, amount: 1 }, 'fi')).toBe('18,5 %');
    expect(deductionBasis({ key: 'union', labelKey: 'x', amount: 1 }, 'fi')).toBe('');
  });
});

describe('bonus windows', () => {
  it('maps rules to pattern swatches', () => {
    expect(swatchFor(rule('evening', 'bonus.evening'))).toBe('s-ilta');
    expect(swatchFor(rule('evening-sun', 'bonus.evening'))).toBe('s-ilta2');
    expect(swatchFor(rule('evening-sunday', 'bonus.eveningSunday'))).toBe('s-ilta2');
    expect(swatchFor(rule('night-early', 'bonus.night'))).toBe('s-yo');
    expect(swatchFor(rule('late-hours', 'bonus.night'))).toBe('s-yo');
    expect(swatchFor(rule('saturday', 'bonus.saturday'))).toBe('s-la');
    expect(swatchFor(rule('saturday-evening', 'bonus.saturdayEveningSundayRate'))).toBe('s-su');
    expect(swatchFor(rule('x', 'bonus.sunday'))).toBe('s-su');
  });

  it('derives the windows that apply on a date (kaupan TES)', () => {
    const tes = getTes('kaupan-tes-2026')!;
    const noHoliday = { isHoliday: () => false };
    // Wednesday: evening 18–24 and night 00–06
    const wed = bonusWindowsForDate('2026-11-25', tes, noHoliday);
    expect(wed.map((w) => [w.cls, w.start, w.end])).toEqual([
      ['s-ilta', 18 * 60, 1440],
      ['s-yo', 0, 360],
    ]);
    // Saturday: night 00–06 + Saturday 13–24, no evening
    const sat = bonusWindowsForDate('2026-11-28', tes, noHoliday);
    expect(sat.map((w) => w.cls).sort()).toEqual(['s-la', 's-yo']);
    // Sunday: whole-day Sunday compensation first, then evening
    const sun = bonusWindowsForDate('2026-11-29', tes, noHoliday);
    expect(sun[0]).toMatchObject({ cls: 's-su', start: 0, end: 1440 });
    expect(sun.map((w) => w.cls)).toContain('s-ilta');
  });

  it('splits wrapping windows and uses holidays', () => {
    const tes = {
      sundayMultiplier: 1,
      bonusRules: [
        { id: 'night', nameKey: 'bonus.night', daysOfWeek: [1, 2, 3, 4, 5], startTime: '22:00', endTime: '06:00', type: 'FIXED_EUR', valueByRegion: { PKS: 1, KL_1: 1 }, appliesOnPublicHoliday: false },
      ] as BonusRule[],
    };
    const ws = bonusWindowsForDate('2026-12-02', tes, { isHoliday: () => false });
    expect(ws.map((w) => [w.start, w.end])).toEqual([
      [0, 360],
      [1320, 1440],
    ]);
    const hol = bonusWindowsForDate('2026-12-02', tes, { isHoliday: () => true });
    expect(hol.map((w) => w.cls)).toEqual(['s-su', 's-yo', 's-yo']);
    expect(bonusWindowsForDate('2026-12-02', tes, { isHoliday: () => false, region: 'MUU_SUOMI' })).toEqual([]);
    // Same region fallback as the engine: an alias, or the only region of the TES.
    expect(bonusWindowsForDate('2026-12-02', { ...tes, regions: ['PKS'] }, { isHoliday: () => false, region: 'MUU_SUOMI' })).toHaveLength(2);
  });

  it('clips windows and builds legend text', () => {
    const ws = [
      { cls: 's-yo' as const, labelKey: 'bonus.night', start: 0, end: 360 },
      { cls: 's-yo' as const, labelKey: 'bonus.night', start: 1320, end: 1440 },
      { cls: 's-ilta' as const, labelKey: 'bonus.evening', start: 1080, end: 1320 },
    ];
    expect(clipWindows(ws, 1200, 1400)).toEqual([
      { cls: 's-yo', labelKey: 'bonus.night', start: 1320, end: 1400 },
      { cls: 's-ilta', labelKey: 'bonus.evening', start: 1200, end: 1320 },
    ]);
    expect(legendFor(ws)).toEqual([
      { cls: 's-yo', labelKey: 'bonus.night', ranges: '00–06, 22–24' },
      { cls: 's-ilta', labelKey: 'bonus.evening', ranges: '18–22' },
    ]);
    expect(pct(720)).toBe(50);
    expect(pct(2000)).toBe(100);
  });
});

describe('day timeline', () => {
  const tes = getTes('kaupan-tes-2026')!;
  const night: CalendarEntry = {
    id: 'n',
    date: '2026-11-25',
    type: 'WORK_SHIFT',
    startIso: '2026-11-25T22:00:00+02:00',
    endIso: '2026-11-26T06:00:00+02:00',
    unpaidBreakMinutes: 30,
  };

  it('draws a night shift with a spill part and next-day windows', () => {
    const m = dayTimeline('2026-11-25', [night], tes, { isHoliday: () => false });
    expect(m.bars.map((b) => [b.kind, b.start, b.end, b.date])).toEqual([
      ['main', 1320, 1440, '2026-11-25'],
      ['spill', 0, 360, '2026-11-26'],
    ]);
    expect(m.segs.map((s) => [s.cls, s.start, s.end])).toEqual([
      ['s-ilta', 1320, 1440],
      ['s-yo', 0, 360],
    ]);
    expect(m.legend.map((l) => l.cls)).toEqual(['s-ilta', 's-yo']);
  });

  it('shows the previous day shift as a ghost and all windows when off', () => {
    const m = dayTimeline('2026-11-26', [night], tes, { isHoliday: () => false });
    expect(m.bars).toEqual([
      expect.objectContaining({ kind: 'ghost', start: 0, end: 360, date: '2026-11-25', from: '22:00', to: '06:00' }),
    ]);
    expect(m.segs.length).toBe(2);
  });

  it('picks the primary entry by start time', () => {
    const a: CalendarEntry = { ...night, id: 'b', startIso: '2026-11-25T08:00:00+02:00' };
    expect(primaryEntry([night, a], '2026-11-25')?.id).toBe('b');
    expect(primaryEntry([night], '2026-11-24')).toBeUndefined();
  });
});

describe('check rows and employer lines', () => {
  const payslip: Payslip = {
    periodStart: '2026-11-16',
    periodEnd: '2026-11-29',
    baseRate: { unit: 'HOURLY', tesMinimum: 13.45, effectiveRate: 13.45, hourlyRate: 13.45, source: 'TES' },
    lines: [
      { key: 'base', labelKey: 'payslip.base', category: 'BASE', quantity: 60, unit: 'h', rate: 13.45, amount: 807 },
      { key: 'bonus.night', labelKey: 'bonus.night', category: 'BONUS', quantity: 7.5, unit: 'h', rate: 1, amount: 7.5 },
      { key: 'sick', labelKey: 'payslip.sick', category: 'SICK', amount: 10 },
      { key: 'sick', labelKey: 'payslip.sick', category: 'SICK', amount: 5 },
    ],
    grossPay: 829.5,
    deductions: [{ key: 'tyel', labelKey: 'deduction.tyel', rate: 0.073, amount: 60.55 }],
    totalDeductions: 60.55,
    workedMinutes: 3600,
    warnings: [],
  };

  it('builds rows with verification status and employer-only lines', () => {
    const employer = [
      { key: 'base', amount: 807 },
      { key: 'bonus.night', amount: 4 },
      { key: 'custom-1', label: 'Bonus', amount: 20 },
    ];
    const v = verifyPayslip(payslip, employer);
    const rows = checkRows(payslip, employer, v);
    expect(rows.map((r) => [r.key, r.kind])).toEqual([
      ['base', 'line'],
      ['bonus.night', 'line'],
      ['sick', 'line'],
      ['gross', 'gross'],
      ['tyel', 'deduction'],
      ['custom-1', 'custom'],
    ]);
    const night = rows.find((r) => r.key === 'bonus.night')!;
    expect(night).toMatchObject({ calculated: 7.5, employer: 4, difference: -3.5, status: 'UNDERPAID', flagged: true });
    expect(rows.find((r) => r.key === 'sick')).toMatchObject({ calculated: 15, employer: null, status: 'MISSING_ON_PAYSLIP' });
    expect(rows.find((r) => r.key === 'gross')).toMatchObject({ employer: null, difference: null, status: null, flagged: false });
    expect(rows.find((r) => r.key === 'custom-1')).toMatchObject({ label: 'Bonus', calculated: null, status: 'NOT_CALCULATED' });
    expect(employerGross(rows)).toBe(831);
    expect(rows.some((r) => r.key === 'net')).toBe(false);
  });

  it('prefers the employer gross line and adds net when given', () => {
    const employer = [{ key: 'gross', amount: 800 }, { key: 'net', amount: 600 }];
    const rows = checkRows(payslip, employer, verifyPayslip(payslip, employer));
    expect(employerGross(rows)).toBe(800);
    expect(rows.find((r) => r.key === 'net')).toMatchObject({ calculated: null, employer: 600, kind: 'net' });
    expect(employerGross(checkRows(payslip, [], null))).toBeNull();
  });

  it('upserts, removes and numbers employer lines', () => {
    const lines = [
      { key: 'base', amount: 1 },
      { key: 'custom-2', label: 'X', amount: 2 },
    ];
    expect(upsertEmployerLine(lines, 'base', 5)).toEqual([{ key: 'base', amount: 5 }, lines[1]]);
    expect(upsertEmployerLine(lines, 'custom-2', 3)).toEqual([lines[0], { key: 'custom-2', label: 'X', amount: 3 }]);
    expect(upsertEmployerLine(lines, 'sick', 4)).toEqual([...lines, { key: 'sick', amount: 4 }]);
    expect(upsertEmployerLine(lines, 'base', null)).toEqual([lines[1]]);
    expect(nextCustomKey(lines)).toBe('custom-3');
    expect(nextCustomKey([])).toBe('custom-1');
  });
});

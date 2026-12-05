import { describe, it, expect } from 'vitest';
import { allocateBonuses, isoWeekdayOf, localDateOf, splitShift } from '../../engine/shiftSplitter';
import type { BonusRule, CalendarEntry, ShiftSegment } from '../../engine/types';

const shift = (startIso: string, endIso: string, unpaidBreakMinutes?: number): CalendarEntry => ({
  id: 'e1',
  date: startIso.slice(0, 10),
  type: 'WORK_SHIFT',
  startIso,
  endIso,
  unpaidBreakMinutes,
});

// Kaupan TES-like rules (2026)
const evening: BonusRule = {
  id: 'evening',
  nameKey: 'bonus.evening',
  daysOfWeek: [1, 2, 3, 4, 5, 7],
  startTime: '18:00',
  endTime: '24:00',
  type: 'FIXED_EUR',
  valueByRegion: { PKS: 4.18, MUU_SUOMI: 4.0 },
  appliesOnPublicHoliday: false,
  excludeOnPublicHoliday: true,
};
const night: BonusRule = {
  id: 'night',
  nameKey: 'bonus.night',
  daysOfWeek: [1, 2, 3, 4, 5, 6],
  startTime: '00:00',
  endTime: '06:00',
  type: 'FIXED_EUR',
  valueByRegion: { PKS: 6.28, MUU_SUOMI: 6.01 },
  appliesOnPublicHoliday: false,
};
const saturday: BonusRule = {
  id: 'saturday',
  nameKey: 'bonus.saturday',
  daysOfWeek: [6],
  startTime: '13:00',
  endTime: '24:00',
  type: 'FIXED_EUR',
  valueByRegion: { PKS: 5.46, MUU_SUOMI: 5.27 },
  appliesOnPublicHoliday: false,
};
const kaupan = [evening, night, saturday];

const pctNightAllDays: BonusRule = {
  id: 'pctNight',
  nameKey: 'bonus.night',
  daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
  startTime: '00:00',
  endTime: '06:00',
  type: 'PERCENTAGE',
  valueByRegion: { PKS: 0.2 },
  appliesOnPublicHoliday: true,
};
const sundayHoliday: BonusRule = {
  id: 'sunday',
  nameKey: 'bonus.sunday',
  daysOfWeek: [7],
  startTime: '00:00',
  endTime: '24:00',
  type: 'PERCENTAGE',
  valueByRegion: { PKS: 1.0 },
  appliesOnPublicHoliday: true,
};

describe('helpers', () => {
  it('localDateOf converts instants to Helsinki local date', () => {
    expect(localDateOf('2026-03-02T22:30:00Z')).toBe('2026-03-03'); // 00:30 +02:00
    expect(localDateOf('2026-07-01T20:59:00Z')).toBe('2026-07-01'); // 23:59 +03:00
    expect(localDateOf('2026-07-01T21:00:00Z')).toBe('2026-07-02');
    expect(() => localDateOf('nope')).toThrow(/Invalid ISO/);
  });
  it('isoWeekdayOf', () => {
    expect(isoWeekdayOf('2026-03-02')).toBe(1);
    expect(isoWeekdayOf('2026-03-07')).toBe(6);
    expect(isoWeekdayOf('2026-03-08')).toBe(7);
    expect(() => isoWeekdayOf('2026-3-8')).toThrow(/Invalid local date/);
  });
});

describe('splitShift', () => {
  it('single-day shift', () => {
    const segs = splitShift(shift('2026-03-02T08:00:00+02:00', '2026-03-02T16:00:00+02:00', 30));
    expect(segs).toEqual([
      {
        entryId: 'e1',
        startIso: '2026-03-02T08:00:00+02:00',
        endIso: '2026-03-02T16:00:00+02:00',
        localDate: '2026-03-02',
        isoWeekday: 1,
        isPublicHoliday: false,
        minutes: 450,
      },
    ]);
  });

  it('midnight-crossing shift splits into two local days', () => {
    const segs = splitShift(shift('2026-03-06T16:00:00+02:00', '2026-03-07T02:00:00+02:00'));
    expect(segs.map((s) => [s.localDate, s.isoWeekday, s.minutes, s.startIso, s.endIso])).toEqual([
      ['2026-03-06', 5, 480, '2026-03-06T16:00:00+02:00', '2026-03-07T00:00:00+02:00'],
      ['2026-03-07', 6, 120, '2026-03-07T00:00:00+02:00', '2026-03-07T02:00:00+02:00'],
    ]);
  });

  it('accepts UTC input and emits Helsinki offsets', () => {
    const segs = splitShift(shift('2026-07-01T19:00:00Z', '2026-07-01T23:00:00Z'));
    expect(segs.map((s) => [s.startIso, s.endIso, s.minutes])).toEqual([
      ['2026-07-01T22:00:00+03:00', '2026-07-02T00:00:00+03:00', 120],
      ['2026-07-02T00:00:00+03:00', '2026-07-02T02:00:00+03:00', 120],
    ]);
  });

  it('DST spring forward: 22:00->06:00 on 2026-03-29 is 7 real hours', () => {
    const segs = splitShift(shift('2026-03-28T22:00:00+02:00', '2026-03-29T06:00:00+03:00'));
    expect(segs.map((s) => [s.localDate, s.minutes])).toEqual([
      ['2026-03-28', 120],
      ['2026-03-29', 300],
    ]);
    expect(segs.reduce((a, s) => a + s.minutes, 0)).toBe(420);
  });

  it('DST fall back: 22:00->06:00 on 2026-10-25 is 9 real hours', () => {
    const segs = splitShift(shift('2026-10-24T22:00:00+03:00', '2026-10-25T06:00:00+02:00'));
    expect(segs.map((s) => [s.localDate, s.minutes])).toEqual([
      ['2026-10-24', 120],
      ['2026-10-25', 420],
    ]);
    expect(segs[1].startIso).toBe('2026-10-25T00:00:00+03:00');
    expect(segs[1].endIso).toBe('2026-10-25T06:00:00+02:00');
  });

  it('shift ending exactly at midnight yields one segment', () => {
    const segs = splitShift(shift('2026-03-02T16:00:00+02:00', '2026-03-03T00:00:00+02:00'));
    expect(segs).toHaveLength(1);
    expect(segs[0].localDate).toBe('2026-03-02');
    expect(segs[0].minutes).toBe(480);
    expect(segs[0].endIso).toBe('2026-03-03T00:00:00+02:00');
  });

  it('shift starting exactly at midnight, full 24h is allowed', () => {
    const segs = splitShift(shift('2026-03-03T00:00:00+02:00', '2026-03-04T00:00:00+02:00'));
    expect(segs.map((s) => [s.localDate, s.minutes])).toEqual([['2026-03-03', 1440]]);
  });

  it('breaks are deducted proportionally with largest remainder', () => {
    // 90 + 30 gross, 45 break -> 33.75 / 11.25 -> 34 / 11
    const a = splitShift(shift('2026-03-02T22:30:00+02:00', '2026-03-03T00:30:00+02:00', 45));
    expect(a.map((s) => s.minutes)).toEqual([56, 19]);
    // 60 + 60 gross, 15 break -> tie 7.5/7.5 -> earlier segment takes the extra minute
    const b = splitShift(shift('2026-03-02T23:00:00+02:00', '2026-03-03T01:00:00+02:00', 15));
    expect(b.map((s) => s.minutes)).toEqual([52, 53]);
    // break longer than shift is clamped
    const c = splitShift(shift('2026-03-02T23:00:00+02:00', '2026-03-03T01:00:00+02:00', 500));
    expect(c.map((s) => s.minutes)).toEqual([0, 0]);
  });

  it('public holiday flags (default Finnish calendar)', () => {
    // Easter Sunday 2026-04-05 -> Easter Monday
    const segs = splitShift(shift('2026-04-05T20:00:00+03:00', '2026-04-06T04:00:00+03:00'));
    expect(segs.map((s) => [s.localDate, s.isoWeekday, s.isPublicHoliday])).toEqual([
      ['2026-04-05', 7, true],
      ['2026-04-06', 1, true],
    ]);
    const normal = splitShift(shift('2026-04-07T20:00:00+03:00', '2026-04-07T22:00:00+03:00'));
    expect(normal[0].isPublicHoliday).toBe(false);
  });

  it('accepts a custom holiday predicate', () => {
    const segs = splitShift(shift('2026-03-02T20:00:00+02:00', '2026-03-03T02:00:00+02:00'), (d) => d === '2026-03-03');
    expect(segs.map((s) => s.isPublicHoliday)).toEqual([false, true]);
  });

  it('validates input', () => {
    expect(() => splitShift({ id: 'x', date: '2026-03-02', type: 'WORK_SHIFT' })).toThrow(/startIso and endIso/);
    expect(() => splitShift(shift('2026-03-02T10:00:00+02:00', '2026-03-02T10:00:00+02:00'))).toThrow(/must be after/);
    expect(() => splitShift(shift('2026-03-02T10:00:00+02:00', '2026-03-02T09:00:00+02:00'))).toThrow(/must be after/);
    expect(() => splitShift(shift('2026-03-02T10:00:00+02:00', '2026-03-03T10:01:00+02:00'))).toThrow(/24 hours/);
    expect(() => splitShift(shift('bad', '2026-03-03T10:01:00+02:00'))).toThrow(/Invalid start/);
    expect(() => splitShift(shift('2026-03-02T10:00:00+02:00', 'bad'))).toThrow(/Invalid end/);
  });
});

describe('allocateBonuses (Kaupan TES-like)', () => {
  it('Fri evening into Sat night with break', () => {
    const segs = splitShift(shift('2026-03-06T16:00:00+02:00', '2026-03-07T02:00:00+02:00', 30));
    expect(segs.map((s) => s.minutes)).toEqual([456, 114]);
    const alloc = allocateBonuses(segs, kaupan, 'PKS', 15);
    expect(alloc).toEqual([
      // the 30 min break is taken outside the bonus windows (16–18 has room for it)
      { ruleId: 'evening', nameKey: 'bonus.evening', entryId: 'e1', localDate: '2026-03-06', minutes: 360, amount: 25.08 },
      { ruleId: 'night', nameKey: 'bonus.night', entryId: 'e1', localDate: '2026-03-07', minutes: 120, amount: 12.56 },
    ]);
  });

  it('Saturday afternoon gets Saturday bonus but not evening bonus', () => {
    const segs = splitShift(shift('2026-03-07T12:00:00+02:00', '2026-03-07T20:00:00+02:00'));
    expect(allocateBonuses(segs, kaupan, 'PKS', 15)).toEqual([
      { ruleId: 'saturday', nameKey: 'bonus.saturday', entryId: 'e1', localDate: '2026-03-07', minutes: 420, amount: 38.22 },
    ]);
    expect(allocateBonuses(segs, kaupan, 'MUU_SUOMI', 15)[0].amount).toBe(36.89);
  });

  it('Sunday evening gets evening bonus; Sunday night does not get night bonus', () => {
    const segs = splitShift(shift('2026-03-08T00:00:00+02:00', '2026-03-08T23:00:00+02:00'));
    const alloc = allocateBonuses(segs, kaupan, 'PKS', 15);
    expect(alloc.map((a) => [a.ruleId, a.minutes, a.amount])).toEqual([['evening', 300, 20.9]]);
  });

  it('DST spring forward night shift', () => {
    const segs = splitShift(shift('2026-03-28T22:00:00+02:00', '2026-03-29T06:00:00+03:00'));
    const alloc = allocateBonuses(segs, [...kaupan, pctNightAllDays], 'PKS', 15);
    expect(alloc.map((a) => [a.ruleId, a.localDate, a.minutes, a.amount])).toEqual([
      ['saturday', '2026-03-28', 120, 10.92],
      ['pctNight', '2026-03-29', 300, 15],
    ]);
  });

  it('DST fall back night shift', () => {
    const segs = splitShift(shift('2026-10-24T22:00:00+03:00', '2026-10-25T06:00:00+02:00'));
    const alloc = allocateBonuses(segs, [pctNightAllDays], 'PKS', 15);
    expect(alloc.map((a) => [a.ruleId, a.localDate, a.minutes, a.amount])).toEqual([
      ['pctNight', '2026-10-25', 420, 21],
    ]);
  });

  it('public holidays: excludeOnPublicHoliday and appliesOnPublicHoliday', () => {
    // Easter Monday 2026-04-06 (a Monday)
    const segs = splitShift(shift('2026-04-06T17:00:00+03:00', '2026-04-06T23:00:00+03:00'));
    const alloc = allocateBonuses(segs, [evening, sundayHoliday], 'PKS', 15.5);
    expect(alloc.map((a) => [a.ruleId, a.minutes, a.amount])).toEqual([['sunday', 360, 93]]);
  });

  it('percentage rule amount uses base hourly rate', () => {
    const rule: BonusRule = { ...evening, id: 'p', type: 'PERCENTAGE', valueByRegion: { PKS: 0.15 } };
    const segs = splitShift(shift('2026-03-02T18:00:00+02:00', '2026-03-02T19:00:00+02:00'));
    // 0.15 * 14.37 = 2.1555 EUR/h * 1 h
    expect(allocateBonuses(segs, [rule], 'PKS', 14.37)[0].amount).toBe(2.16);
  });

  it('wrap-around windows are split into [00:00,end) and [start,24:00) on the same local date', () => {
    const wrap: BonusRule = { ...night, id: 'wrap', daysOfWeek: [2], startTime: '22:00', endTime: '06:00' };
    // Tue 20:00 -> Wed 08:00: only Tuesday's 22-24 qualifies
    const segs = splitShift(shift('2026-03-03T20:00:00+02:00', '2026-03-04T08:00:00+02:00'));
    expect(allocateBonuses(segs, [wrap], 'PKS', 15).map((a) => [a.localDate, a.minutes])).toEqual([
      ['2026-03-03', 120],
    ]);
    // Tue 03:00 -> 23:00 gets both morning and evening parts
    const segs2 = splitShift(shift('2026-03-03T03:00:00+02:00', '2026-03-03T23:00:00+02:00'));
    expect(allocateBonuses(segs2, [wrap], 'PKS', 15)[0].minutes).toBe(180 + 60);
    // endTime 00:00 acts like 24:00
    const toMidnight: BonusRule = { ...wrap, startTime: '20:00', endTime: '00:00' };
    expect(allocateBonuses(segs2, [toMidnight], 'PKS', 15)[0].minutes).toBe(180);
  });

  it('the break is taken outside the bonus window when the shift allows it', () => {
    const rule: BonusRule = { ...evening, startTime: '11:00', endTime: '12:00' };
    const segs = splitShift(shift('2026-03-02T10:00:00+02:00', '2026-03-02T12:00:00+02:00', 5));
    expect(allocateBonuses(segs, [rule], 'PKS', 15)[0].minutes).toBe(60);
    // a break longer than the time outside the window cuts into it: 2 h shift, 90 min break -> 30 min
    const long = splitShift(shift('2026-03-02T10:00:00+02:00', '2026-03-02T12:00:00+02:00', 90));
    expect(allocateBonuses(long, [rule], 'PKS', 15)[0].minutes).toBe(30);
  });

  it('the bonus cap is per shift and used up in time order across midnight', () => {
    // 20:00–02:00 entirely inside an all-night window, 60 min break -> 300 min: 240 before midnight, 60 after
    const rule: BonusRule = { ...evening, daysOfWeek: [1, 2, 3, 4, 5, 6, 7], startTime: '20:00', endTime: '06:00' };
    const segs = splitShift(shift('2026-03-02T20:00:00+02:00', '2026-03-03T02:00:00+02:00', 60));
    expect(allocateBonuses(segs, [rule], 'PKS', 15).map((a) => [a.localDate, a.minutes])).toEqual([
      ['2026-03-02', 240],
      ['2026-03-03', 60],
    ]);
  });

  it('skips missing regions, zero overlaps and empty segments', () => {
    const segs = splitShift(shift('2026-03-02T08:00:00+02:00', '2026-03-02T16:00:00+02:00'));
    expect(allocateBonuses(segs, kaupan, 'KL_1', 15)).toEqual([]);
    expect(allocateBonuses(segs, kaupan, 'PKS', 15)).toEqual([]);
    const zeroNet = splitShift(shift('2026-03-02T18:00:00+02:00', '2026-03-02T19:00:00+02:00', 60));
    expect(allocateBonuses(zeroNet, kaupan, 'PKS', 15)).toEqual([]);
    const degenerate: ShiftSegment = { ...segs[0], endIso: segs[0].startIso, minutes: 10 };
    expect(allocateBonuses([degenerate], kaupan, 'PKS', 15)).toEqual([]);
  });

  it('rejects malformed rule times', () => {
    const segs = splitShift(shift('2026-03-02T18:00:00+02:00', '2026-03-02T19:00:00+02:00'));
    expect(() => allocateBonuses(segs, [{ ...evening, startTime: '6pm' }], 'PKS', 15)).toThrow(/Invalid time/);
    expect(() => allocateBonuses(segs, [{ ...evening, endTime: '24:30' }], 'PKS', 15)).toThrow(/Invalid time/);
    expect(() => allocateBonuses(segs, [{ ...evening, endTime: '18:60' }], 'PKS', 15)).toThrow(/Invalid time/);
  });
});

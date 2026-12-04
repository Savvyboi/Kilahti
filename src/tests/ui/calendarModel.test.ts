import { describe, expect, it } from 'vitest';
import type { CalendarEntry } from '../../engine/types';
import {
  dateForKey,
  entryPill,
  holidayMap,
  overnightSpill,
  periodRows,
  shiftLetter,
  shortTime,
  sortEntries,
} from '../../ui/components/CalendarModel';
import { monthGrid, shiftIsoRange } from '../../ui/lib/time';

function work(date: string, start: string, end: string, id = `w-${date}-${start}`): CalendarEntry {
  return { id, date, type: 'WORK_SHIFT', ...shiftIsoRange(date, start, end) };
}

describe('calendar pills', () => {
  it('classifies shifts by start hour', () => {
    expect(shiftLetter('00:00')).toBe('A');
    expect(shiftLetter('11:59')).toBe('A');
    expect(shiftLetter('12:00')).toBe('I');
    expect(shiftLetter('19:59')).toBe('I');
    expect(shiftLetter('20:00')).toBe('Y');
    expect(shiftLetter('23:00')).toBe('Y');
  });

  it('formats short times', () => {
    expect(shortTime('07:00')).toBe('07');
    expect(shortTime('07:30')).toBe('07.30');
  });

  it('builds work pills with time text', () => {
    expect(entryPill(work('2026-11-16', '07:00', '15:00'))).toEqual({ cls: 'pill p-work', letter: 'A', type: 'WORK_SHIFT', time: '07–15' });
    expect(entryPill(work('2026-11-17', '14:00', '22:30')).letter).toBe('I');
    expect(entryPill(work('2026-11-17', '14:00', '22:30')).time).toBe('14–22.30');
    expect(entryPill(work('2026-11-25', '22:00', '06:00'))).toMatchObject({ letter: 'Y', time: '22–06' });
    expect(entryPill({ id: 'x', date: '2026-11-25', type: 'WORK_SHIFT' })).toEqual({ cls: 'pill p-work', letter: 'A', type: 'WORK_SHIFT' });
  });

  it('builds absence pills', () => {
    const abs = (type: CalendarEntry['type']) => entryPill({ id: type, date: '2026-11-19', type });
    expect(abs('SICK_LEAVE')).toMatchObject({ cls: 'pill p-sick', letter: 'S' });
    expect(abs('ANNUAL_LEAVE')).toMatchObject({ cls: 'pill p-hol', letter: 'V' });
    expect(abs('PAID_ABSENCE')).toMatchObject({ cls: 'pill p-paid', letter: 'P' });
    expect(abs('UNPAID_LEAVE')).toMatchObject({ cls: 'pill p-unpaid', letter: '0' });
  });

  it('sorts work shifts by start, then absences', () => {
    const sick: CalendarEntry = { id: 's', date: '2026-11-16', type: 'SICK_LEAVE' };
    const late = work('2026-11-16', '18:00', '20:00', 'late');
    const early = work('2026-11-16', '06:00', '10:00', 'early');
    expect(sortEntries([sick, late, early]).map((e) => e.id)).toEqual(['early', 'late', 's']);
  });
});

describe('overnight spill', () => {
  it('reports the end time when the previous day shift crosses midnight', () => {
    expect(overnightSpill('2026-11-26', [work('2026-11-25', '22:00', '06:00')])).toBe('06:00');
  });
  it('ignores shifts ending by midnight and absences', () => {
    expect(overnightSpill('2026-11-26', [work('2026-11-25', '16:00', '00:00')])).toBeNull();
    expect(overnightSpill('2026-11-26', [{ id: 's', date: '2026-11-25', type: 'SICK_LEAVE' }])).toBeNull();
    expect(overnightSpill('2026-11-26', undefined)).toBeNull();
  });
});

describe('period rows', () => {
  it('brackets the weeks overlapping the period', () => {
    const rows = periodRows(monthGrid('2026-11'), { start: '2026-11-16', end: '2026-11-29' });
    expect(rows.map((r) => r.cls)).toEqual(['wrow', 'wrow', 'wrow', 'wrow per per-first', 'wrow per per-last', 'wrow']);
    expect(rows.map((r) => r.isFirstPeriodRow)).toEqual([false, false, false, true, false, false]);
  });
  it('handles a period inside a single week and a period outside the grid', () => {
    const grid = monthGrid('2026-11');
    expect(periodRows(grid, { start: '2026-11-10', end: '2026-11-11' })[2].cls).toBe('wrow per per-first per-last');
    expect(periodRows(grid, { start: '2027-01-01', end: '2027-01-14' }).every((r) => r.cls === 'wrow')).toBe(true);
  });
});

describe('holidays and keyboard', () => {
  it('maps public holidays across years', () => {
    const m = holidayMap(monthGrid('2026-12').flat());
    expect(m.get('2026-12-06')).toBe('holiday.independenceDay');
    expect(m.get('2026-12-25')).toBe('holiday.christmasDay');
    expect(m.get('2026-12-24')).toBeUndefined();
    expect(m.get('2027-01-01')).toBe('holiday.newYear');
  });

  it('moves dates with navigation keys', () => {
    expect(dateForKey('2026-11-30', 'ArrowRight')).toBe('2026-12-01');
    expect(dateForKey('2026-11-01', 'ArrowLeft')).toBe('2026-10-31');
    expect(dateForKey('2026-11-18', 'ArrowUp')).toBe('2026-11-11');
    expect(dateForKey('2026-11-18', 'ArrowDown')).toBe('2026-11-25');
    expect(dateForKey('2026-11-18', 'Home')).toBe('2026-11-16');
    expect(dateForKey('2026-11-18', 'End')).toBe('2026-11-22');
    expect(dateForKey('2026-01-31', 'PageDown')).toBe('2026-02-28');
    expect(dateForKey('2026-01-15', 'PageUp')).toBe('2025-12-15');
    expect(dateForKey('2026-01-15', 'Enter')).toBeNull();
  });
});

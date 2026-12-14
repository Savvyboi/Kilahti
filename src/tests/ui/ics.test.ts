import { describe, expect, it } from 'vitest';
import { exportShiftsIcs, parseIcs } from '../../ui/lib/ics';
import { expandRotation } from '../../ui/lib/rotation';
import type { CalendarEntry } from '../../engine/types';
import type { ShiftTemplate } from '../../db/database';

const ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:a1',
  'SUMMARY:Ilta\\, kassa',
  'DTSTART:20261102T120000Z',
  'DTEND:20261102T200000Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:a2',
  'DTSTART;TZID=Europe/Helsinki:20261103T220000',
  'DTEND;TZID=Europe/Helsinki:20261104T060000',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:a3',
  'DTSTART;TZID="FLE Standard Time":20261105T070000',
  'DURATION:PT8H',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:a4',
  'DTSTART:20261106T070000',
  'DTEND:20261106T1',
  ' 50000',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'DTSTART;VALUE=DATE:20261107',
  'DTEND;VALUE=DATE:20261108',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

describe('ics import', () => {
  it('reads UTC, TZID, Windows zones, DURATION, floating times and folded lines', () => {
    const r = parseIcs(ICS);
    expect(r.skipped).toBe(1);
    expect(r.shifts.map((s) => [s.uid, s.date, s.start, s.end])).toEqual([
      ['a1', '2026-11-02', '14:00', '22:00'],
      ['a2', '2026-11-03', '22:00', '06:00'],
      ['a3', '2026-11-05', '07:00', '15:00'],
      ['a4', '2026-11-06', '07:00', '15:00'],
    ]);
    expect(r.shifts[0].summary).toBe('Ilta, kassa');
    expect(r.shifts[1]).toMatchObject({ startIso: '2026-11-03T22:00:00+02:00', endIso: '2026-11-04T06:00:00+02:00' });
  });

  it('skips events longer than 24 h or with the end before the start', () => {
    const bad = 'BEGIN:VEVENT\nDTSTART:20261102T120000Z\nDTEND:20261104T120000Z\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART:20261102T120000Z\nDTEND:20261102T110000Z\nEND:VEVENT';
    expect(parseIcs(bad)).toEqual({ shifts: [], skipped: 2 });
  });
});

describe('ics export', () => {
  const entries: CalendarEntry[] = [
    { id: 'x', date: '2026-11-02', type: 'WORK_SHIFT', startIso: '2026-11-02T14:00:00+02:00', endIso: '2026-11-02T22:00:00+02:00', notes: 'secret' },
    { id: 'y', date: '2026-11-03', type: 'SICK_LEAVE' },
  ];

  it('writes shifts only, with the commute buffer and no pay data', () => {
    const ics = exportShiftsIcs(entries, { title: 'Työvuoro', bufferMinutes: 30, now: Date.UTC(2026, 11, 14) });
    expect(ics).toContain('DTSTART:20261102T113000Z');
    expect(ics).toContain('DTEND:20261102T203000Z');
    expect(ics).toContain('SUMMARY:Työvuoro');
    expect(ics).not.toContain('secret');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    // Round trip.
    expect(parseIcs(ics).shifts[0]).toMatchObject({ date: '2026-11-02', start: '13:30', end: '22:30' });
  });
});

describe('rotation brush', () => {
  const tpl = (id: string): ShiftTemplate => ({ id, name: id, startTime: '07:00', endTime: '15:00', unpaidBreakMinutes: 0 });
  it('repeats the pattern', () => {
    const r = expandRotation('2026-11-02', '2026-11-08', ['a', 'b', null], [tpl('a'), tpl('b')]);
    expect(r.map((x) => `${x.date}:${x.template.id}`)).toEqual(['2026-11-02:a', '2026-11-03:b', '2026-11-05:a', '2026-11-06:b', '2026-11-08:a']);
    expect(expandRotation('2026-11-02', '2026-11-01', ['a'], [tpl('a')])).toEqual([]);
    expect(expandRotation('2026-11-02', '2026-11-03', ['zzz'], [tpl('a')])).toEqual([]);
  });
});

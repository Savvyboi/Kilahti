import { describe, it, expect } from 'vitest';
import {
  easterSunday,
  getFinnishEves,
  getFinnishPublicHolidays,
  isFinnishPublicHoliday,
} from '../../engine/holidays';

const map = (year: number) => Object.fromEntries(getFinnishPublicHolidays(year).map((h) => [h.id, h.date]));

describe('easterSunday', () => {
  it.each([
    [2024, '2024-03-31'],
    [2025, '2025-04-20'],
    [2026, '2026-04-05'],
    [2027, '2027-03-28'],
    [2038, '2038-04-25'],
    [2285, '2285-03-22'],
  ])('%i -> %s', (year, expected) => {
    expect(easterSunday(year).toISOString().slice(0, 10)).toBe(expected);
  });
});

describe('getFinnishPublicHolidays', () => {
  it('2025', () => {
    expect(map(2025)).toEqual({
      newYear: '2025-01-01',
      epiphany: '2025-01-06',
      goodFriday: '2025-04-18',
      easterSunday: '2025-04-20',
      easterMonday: '2025-04-21',
      mayDay: '2025-05-01',
      ascension: '2025-05-29',
      pentecost: '2025-06-08',
      midsummerDay: '2025-06-21',
      allSaints: '2025-11-01',
      independenceDay: '2025-12-06',
      christmasDay: '2025-12-25',
      stStephensDay: '2025-12-26',
    });
  });

  it('2026', () => {
    expect(map(2026)).toEqual({
      newYear: '2026-01-01',
      epiphany: '2026-01-06',
      goodFriday: '2026-04-03',
      easterSunday: '2026-04-05',
      easterMonday: '2026-04-06',
      mayDay: '2026-05-01',
      ascension: '2026-05-14',
      pentecost: '2026-05-24',
      midsummerDay: '2026-06-20',
      allSaints: '2026-10-31',
      independenceDay: '2026-12-06',
      christmasDay: '2026-12-25',
      stStephensDay: '2026-12-26',
    });
  });

  it('2027', () => {
    expect(map(2027)).toEqual({
      newYear: '2027-01-01',
      epiphany: '2027-01-06',
      goodFriday: '2027-03-26',
      easterSunday: '2027-03-28',
      easterMonday: '2027-03-29',
      mayDay: '2027-05-01',
      ascension: '2027-05-06',
      pentecost: '2027-05-16',
      midsummerDay: '2027-06-26',
      allSaints: '2027-11-06',
      independenceDay: '2027-12-06',
      christmasDay: '2027-12-25',
      stStephensDay: '2027-12-26',
    });
  });

  it('is sorted by date, has 13 entries and nameKeys', () => {
    const list = getFinnishPublicHolidays(2027);
    expect(list).toHaveLength(13);
    const dates = list.map((h) => h.date);
    expect([...dates].sort()).toEqual(dates);
    for (const h of list) expect(h.nameKey).toBe(`holiday.${h.id}`);
  });

  it('Midsummer Day and All Saints are always Saturdays in range', () => {
    for (let y = 2000; y <= 2060; y++) {
      const m = map(y);
      const ms = new Date(`${m.midsummerDay}T00:00:00Z`);
      const as = new Date(`${m.allSaints}T00:00:00Z`);
      expect(ms.getUTCDay()).toBe(6);
      expect(as.getUTCDay()).toBe(6);
      expect(m.midsummerDay >= `${y}-06-20` && m.midsummerDay <= `${y}-06-26`).toBe(true);
      expect(m.allSaints >= `${y}-10-31` && m.allSaints <= `${y}-11-06`).toBe(true);
    }
  });
});

describe('getFinnishEves', () => {
  it('2026', () => {
    expect(getFinnishEves(2026)).toEqual([
      { date: '2026-04-04', id: 'easterSaturday', nameKey: 'holiday.easterSaturday' },
      { date: '2026-06-19', id: 'midsummerEve', nameKey: 'holiday.midsummerEve' },
      { date: '2026-12-24', id: 'christmasEve', nameKey: 'holiday.christmasEve' },
      { date: '2026-12-31', id: 'newYearsEve', nameKey: 'holiday.newYearsEve' },
    ]);
  });
  it('2025 midsummer eve is Friday Jun 20', () => {
    expect(getFinnishEves(2025).find((e) => e.id === 'midsummerEve')?.date).toBe('2025-06-20');
  });
});

describe('isFinnishPublicHoliday', () => {
  it('detects holidays and non-holidays (cached across calls)', () => {
    expect(isFinnishPublicHoliday('2026-04-05')).toBe(true);
    expect(isFinnishPublicHoliday('2026-04-06')).toBe(true);
    expect(isFinnishPublicHoliday('2026-04-07')).toBe(false);
    expect(isFinnishPublicHoliday('2026-12-24')).toBe(false); // eve, not a holiday
    expect(isFinnishPublicHoliday('2026-12-25')).toBe(true);
    expect(isFinnishPublicHoliday('2025-06-21')).toBe(true);
  });
  it('returns false for garbage input', () => {
    expect(isFinnishPublicHoliday('abcd-01-01')).toBe(false);
  });
});

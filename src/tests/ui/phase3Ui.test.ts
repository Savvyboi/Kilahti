/**
 * Phase 3 UI logic: countable pay by payday for the työssäoloehto tracker,
 * and the new profile fields in backups.
 */
import { describe, expect, it } from 'vitest';
import { userProfileSchema } from '../../db/backup';
import { employmentCondition } from '../../engine/employmentCondition';
import { getTes } from '../../engine/tes/registry';
import type { CalendarEntry, UserProfile } from '../../engine/types';
import { defaultProfile } from '../../ui/model/actions';
import { paymentsForCondition } from '../../ui/model/compute';

const tes = getTes('kaupan-tes-2026')!;
const profile: UserProfile = { ...defaultProfile(), id: 'p', region: 'PKS' };
// Kaupan myyjä PKS 0 y: 13.66 €/h → one 8 h weekday shift = 109.28 €.
const shift = (date: string): CalendarEntry => ({ id: date, date, type: 'WORK_SHIFT', startIso: `${date}T08:00:00+02:00`, endIso: `${date}T16:00:00+02:00` });

describe('paymentsForCondition', () => {
  const entries = [shift('2026-10-05'), shift('2026-11-02'), shift('2026-11-03'), shift('2026-12-01')];

  it('credits each period to its payday, skipping empty periods', () => {
    const cfg = { kind: 'MONTH' as const, paydayOffsetDays: 15 };
    // On 14 Dec, November's pay (paid 15 Dec) has not come yet.
    expect(paymentsForCondition(profile, tes, entries, cfg, '2026-01-01', '2026-12-14', '2026-01-05')).toEqual([{ paymentDate: '2026-11-15', amount: 109.28 }]);
    const p = paymentsForCondition(profile, tes, entries, cfg, '2026-01-01', '2026-12-15', '2026-01-05');
    // December's pay comes on 2027-01-15, after the as-of date.
    expect(p).toEqual([
      { paymentDate: '2026-11-15', amount: 109.28 },
      { paymentDate: '2026-12-15', amount: 218.56 },
    ]);
    const r = employmentCondition({ payments: p, asOf: '2026-12-15', manual: { '2026-12': 800 } });
    expect(r.months.at(-1)).toEqual({ month: '2026-12', pay: 1018.56, credit: 1 });
  });

  it('stops at the start of the window', () => {
    const p = paymentsForCondition(profile, tes, entries, { kind: 'MONTH' }, '2026-11-01', '2026-12-31', '2026-01-05');
    expect(p.map((x) => x.paymentDate)).toEqual(['2026-11-30', '2026-12-31']);
  });
});

describe('backup schema', () => {
  it('accepts the phase 3 profile fields and rejects bad ones', () => {
    const p = {
      ...profile,
      commute: { kmOneWay: 12.5, publicTransportTripEur: 3.2, carAlways: true },
      milestones: { experienceNextYearDate: '2027-03-01', contractMinWeeklyHours: 10, lastHoursReviewDate: '2026-06-30' },
      timeBank: [{ id: 'a', date: '2026-11-02', hours: -7.5, note: 'pekkas' }],
      otherPayByMonth: { '2026-11': 500 },
    };
    expect(userProfileSchema.parse(p)).toEqual(p);
    expect(() => userProfileSchema.parse({ ...p, otherPayByMonth: { '2026-1': 5 } })).toThrow();
    expect(() => userProfileSchema.parse({ ...p, commute: { kmOneWay: -1 } })).toThrow();
  });
});

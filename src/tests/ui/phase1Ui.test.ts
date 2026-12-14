import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { parseBackup } from '../../db/backup';
import { KilahtiDB } from '../../db/database';
import type { CalendarEntry, UserProfile } from '../../engine/types';
import { evaluateDraft, profileToDraft } from '../../ui/components/ProfileHelpers';
import { isPayPeriodConfig, paymentDateFor } from '../../ui/lib/periods';
import { defaultProfile, saveDay, saveEntryOptions } from '../../ui/model/actions';
import { getTes } from '../../engine/tes/registry';
import { incomeEarlierInPaymentYear } from '../../ui/model/compute';

describe('payday', () => {
  it('is the period end plus the offset', () => {
    expect(paymentDateFor({ start: '2026-12-01', end: '2026-12-31' }, { kind: 'MONTH' })).toBe('2026-12-31');
    expect(paymentDateFor({ start: '2026-12-01', end: '2026-12-31' }, { kind: 'MONTH', paydayOffsetDays: 15 })).toBe('2027-01-15');
  });

  it('validates the stored config', () => {
    expect(isPayPeriodConfig({ kind: 'MONTH', paydayOffsetDays: 15 })).toBe(true);
    expect(isPayPeriodConfig({ kind: 'MONTH', paydayOffsetDays: -1 })).toBe(false);
    expect(isPayPeriodConfig({ kind: 'MONTH', paydayOffsetDays: 1.5 })).toBe(false);
    expect(isPayPeriodConfig({ kind: 'MONTH', paydayOffsetDays: 61 })).toBe(false);
  });
});

describe('profile draft: birth date, KTA, payday', () => {
  const profile: UserProfile = { ...defaultProfile(), id: 'p', birthDate: '1990-05-01', ktaHourlyRate: 15.5 };

  it('round-trips', () => {
    const d = profileToDraft(profile, { kind: 'MONTH', paydayOffsetDays: 10 }, 'fi');
    expect(d).toMatchObject({ birthDate: '1990-05-01', kta: '15,5', paydayOffset: '10' });
    const r = evaluateDraft(d);
    expect(r.errors).toEqual({});
    expect(r.patch).toMatchObject({ birthDate: '1990-05-01', ktaHourlyRate: 15.5 });
    expect(r.period).toEqual({ kind: 'MONTH', paydayOffsetDays: 10 });
  });

  it('flags invalid values', () => {
    const d = { ...profileToDraft(profile, { kind: 'MONTH' }, 'en'), birthDate: '1990-02-30', kta: '0', paydayOffset: '99' };
    expect(evaluateDraft(d).errors).toEqual({ birthDate: 'invalid', kta: 'range', paydayOffset: 'range' });
  });

  it('empty fields clear the values', () => {
    const d = { ...profileToDraft(profile, { kind: 'MONTH' }, 'en'), birthDate: '', kta: '', paydayOffset: '0' };
    const r = evaluateDraft(d);
    expect(r.patch.birthDate).toBeUndefined();
    expect(r.patch.ktaHourlyRate).toBeUndefined();
    expect(r.period).toEqual({ kind: 'MONTH' });
  });
});

describe('backup keeps the new fields', () => {
  it('parses profile and entry options', () => {
    const file = {
      app: 'kilahti',
      schemaVersion: 1,
      exportedAt: '2026-12-14T00:00:00Z',
      profiles: [{ ...defaultProfile(), id: 'p', birthDate: '1990-05-01', ktaHourlyRate: 15.5 }],
      entries: [
        {
          id: 'e',
          date: '2026-11-02',
          type: 'WORK_SHIFT',
          startIso: '2026-11-02T14:00:00+02:00',
          endIso: '2026-11-02T22:00:00+02:00',
          unpaidBreakMinutes: 30,
          breakPlacement: 'AT',
          breakStartTime: '18:00',
        },
        { id: 's', date: '2026-11-03', type: 'SICK_LEAVE', absencePlanning: 'PLANNED' },
      ],
      payPeriods: [],
      shiftTemplates: [],
      settings: {},
    };
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.profiles[0]).toMatchObject({ birthDate: '1990-05-01', ktaHourlyRate: 15.5 });
    expect(parsed.entries[0]).toMatchObject({ breakPlacement: 'AT', breakStartTime: '18:00' });
    expect(parsed.entries[1]).toMatchObject({ absencePlanning: 'PLANNED' });
  });
});

describe('entry options', () => {
  let db: KilahtiDB | undefined;
  afterEach(async () => {
    await db?.delete();
  });

  it('are kept when the shift times change, dropped when the type changes', async () => {
    db = new KilahtiDB(`kilahti-p1-${Date.now()}`);
    const saved = (await saveDay('2026-11-02', { type: 'WORK_SHIFT', start: '14:00', end: '22:00', breakMinutes: 30 }, undefined, db))!;
    await saveEntryOptions(saved, { breakPlacement: 'END' }, db);
    let e = (await db.entries.get(saved.id))!;
    expect(e.breakPlacement).toBe('END');
    await saveDay('2026-11-02', { type: 'WORK_SHIFT', start: '13:00', end: '22:00', breakMinutes: 30 }, e, db);
    e = (await db.entries.get(saved.id))!;
    expect(e.breakPlacement).toBe('END');
    await saveEntryOptions(e, { breakPlacement: undefined }, db);
    e = (await db.entries.get(saved.id))!;
    expect('breakPlacement' in e).toBe(false);
    await saveEntryOptions(e, { breakPlacement: 'START' }, db);
    e = (await db.entries.get(saved.id))!;
    await saveDay('2026-11-02', { type: 'SICK_LEAVE', hours: 8 }, e, db);
    e = (await db.entries.get(saved.id))!;
    expect(e.breakPlacement).toBeUndefined();
  });
});

describe('income earlier in the payment year', () => {
  const tes = getTes('kaupan-tes-2026')!;
  const profile: UserProfile = { ...defaultProfile(), id: 'p', region: 'PKS' };
  // Kaupan myyjä PKS 0 y: 13.66 €/h. One 8 h weekday shift (no bonuses) per month = 109.28.
  const shift = (date: string): CalendarEntry => ({
    id: date,
    date,
    type: 'WORK_SHIFT',
    startIso: `${date}T08:00:00+02:00`,
    endIso: `${date}T16:00:00+02:00`,
  });
  const entries = [shift('2026-10-05'), shift('2026-11-02'), shift('2026-12-01')];

  it('sums the earlier periods paid in the same year', () => {
    // December period, paid 2026-12-31: Oct + Nov = 218.56.
    expect(incomeEarlierInPaymentYear(profile, tes, entries, { start: '2026-12-01', end: '2026-12-31' }, { kind: 'MONTH' })).toBe(218.56);
  });

  it('follows the payday into the next year', () => {
    // Paid on the 15th of the next month: December's period is paid in 2027, so nothing earlier in 2027.
    const cfg = { kind: 'MONTH' as const, paydayOffsetDays: 15 };
    expect(incomeEarlierInPaymentYear(profile, tes, entries, { start: '2026-12-01', end: '2026-12-31' }, cfg)).toBe(0);
    // November's period (paid 2026-12-15): Oct (paid 11-15) counts; Sep..Jan periods hold nothing.
    expect(incomeEarlierInPaymentYear(profile, tes, entries, { start: '2026-11-01', end: '2026-11-30' }, cfg)).toBe(109.28);
  });
});

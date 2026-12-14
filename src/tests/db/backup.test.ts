import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BackupValidationError,
  exportBackup,
  importBackup,
  parseBackup,
  serializeBackup,
  type BackupFile,
} from '../../db/backup';
import {
  KilahtiDB,
  getSetting,
  listEntriesInRange,
  listShiftTemplates,
  saveProfile,
  savePayPeriod,
  setSetting,
  upsertEntry,
} from '../../db/database';
import type { UserProfile } from '../../engine/types';

let counter = 0;
const uniqueName = () => `kilahti-backup-test-${Date.now()}-${counter++}`;

const profile: UserProfile = {
  id: 'p1',
  tesId: 'kaupan-tes-2026',
  experienceYears: 2,
  region: 'MUU_SUOMI',
  employmentType: 'HOURLY',
  workingTimeModel: 'GENERAL',
  ageGroup: '18_TO_64',
  taxCard: { baseRate: 0.2, additionalRate: 0.4, annualIncomeLimit: 30000 },
  unionFeeRate: 0.013,
};

const dbs: KilahtiDB[] = [];
async function openDb(): Promise<KilahtiDB> {
  const db = new KilahtiDB(uniqueName());
  await db.open();
  dbs.push(db);
  return db;
}

async function seed(db: KilahtiDB) {
  await saveProfile(profile, db);
  await upsertEntry(
    {
      id: 'e1',
      date: '2026-03-02',
      type: 'WORK_SHIFT',
      startIso: '2026-03-02T14:00:00+02:00',
      endIso: '2026-03-02T22:00:00+02:00',
      unpaidBreakMinutes: 30,
      notes: 'ilta',
    },
    db,
  );
  await upsertEntry({ id: 'e2', date: '2026-03-03', type: 'SICK_LEAVE', paidHoursOverride: 7.5 }, db);
  await savePayPeriod(
    {
      id: 'pp1',
      profileId: 'p1',
      start: '2026-03-01',
      end: '2026-03-31',
      employerPayslip: [{ key: 'base', label: 'Tuntipalkka', amount: 1000, quantity: 80 }],
    },
    db,
  );
  await setSetting('locale', 'en', db);
  await setSetting('activeProfileId', 'p1', db);
}

let source: KilahtiDB;

beforeEach(async () => {
  source = await openDb();
  await seed(source);
});

afterEach(async () => {
  for (const db of dbs.splice(0)) {
    db.close();
    await db.delete();
  }
});

describe('exportBackup', () => {
  it('produces a complete backup file', async () => {
    const backup = await exportBackup(source);
    expect(backup.app).toBe('kilahti');
    expect(backup.schemaVersion).toBe(1);
    expect(Number.isNaN(Date.parse(backup.exportedAt))).toBe(false);
    expect(backup.profiles).toEqual([profile]);
    expect(backup.entries.map((e) => e.id)).toEqual(['e1', 'e2']);
    expect(backup.payPeriods[0].employerPayslip?.[0].amount).toBe(1000);
    expect(backup.shiftTemplates).toHaveLength(3);
    expect(backup.settings).toEqual({ locale: 'en', activeProfileId: 'p1' });
  });

  it('round-trips through JSON into an empty database', async () => {
    const json = serializeBackup(await exportBackup(source));
    const target = await openDb();
    const result = await importBackup(target, json, { mode: 'replace' });
    expect(result.counts).toEqual({ profiles: 1, entries: 2, payPeriods: 1, shiftTemplates: 3, settings: 2, customTes: 0 });

    const a = await exportBackup(source);
    const b = await exportBackup(target);
    expect({ ...b, exportedAt: '' }).toEqual({ ...a, exportedAt: '' });
  });
});

describe('importBackup', () => {
  function makeBackup(overrides: Partial<BackupFile> = {}): BackupFile {
    return {
      app: 'kilahti',
      schemaVersion: 1,
      exportedAt: '2026-04-01T10:00:00.000Z',
      profiles: [{ ...profile, experienceYears: 9 }],
      entries: [{ id: 'e9', date: '2026-04-10', type: 'ANNUAL_LEAVE' }],
      payPeriods: [],
      shiftTemplates: [{ id: 't1', name: 'Oma', startTime: '09:00', endTime: '17:00', unpaidBreakMinutes: 30 }],
      settings: { locale: 'fi' },
      ...overrides,
    };
  }

  it('replace mode wipes existing data first', async () => {
    await importBackup(source, makeBackup(), { mode: 'replace' });
    expect(await source.profiles.toArray()).toEqual([{ ...profile, experienceYears: 9 }]);
    expect((await listEntriesInRange('2026-01-01', '2026-12-31', source)).map((e) => e.id)).toEqual(['e9']);
    expect(await source.payPeriods.count()).toBe(0);
    expect((await listShiftTemplates(source)).map((t) => t.id)).toEqual(['t1']);
    expect(await getSetting('locale', source)).toBe('fi');
    expect(await getSetting('activeProfileId', source)).toBeUndefined();
  });

  it('merge mode upserts by id and keeps unrelated data', async () => {
    const result = await importBackup(source, makeBackup(), { mode: 'merge' });
    expect(result.mode).toBe('merge');
    expect((await source.profiles.get('p1'))?.experienceYears).toBe(9);
    expect((await listEntriesInRange('2026-01-01', '2026-12-31', source)).map((e) => e.id)).toEqual([
      'e1',
      'e2',
      'e9',
    ]);
    expect(await source.payPeriods.count()).toBe(1);
    expect(await source.shiftTemplates.count()).toBe(4);
    expect(await getSetting('locale', source)).toBe('fi');
    expect(await getSetting('activeProfileId', source)).toBe('p1');
  });

  it('rejects a file from another app with a readable error', async () => {
    await expect(importBackup(source, { ...makeBackup(), app: 'other' }, { mode: 'replace' })).rejects.toThrow(
      /Not a Kilahti backup file/,
    );
  });

  it('rejects unsupported schema versions', async () => {
    await expect(
      importBackup(source, { ...makeBackup(), schemaVersion: 2 }, { mode: 'merge' }),
    ).rejects.toThrow(/Unsupported backup schema version 2.*newer version/);
    await expect(
      importBackup(source, { ...makeBackup(), schemaVersion: '1' }, { mode: 'merge' }),
    ).rejects.toThrow(/Unsupported backup schema version "1"/);
  });

  it('rejects non-objects and invalid JSON strings', async () => {
    await expect(importBackup(source, '{not json', { mode: 'merge' })).rejects.toThrow(/not valid JSON/);
    await expect(importBackup(source, [1, 2], { mode: 'merge' })).rejects.toThrow(/must be a JSON object/);
    await expect(importBackup(source, null, { mode: 'merge' })).rejects.toThrow(BackupValidationError);
  });

  it('lists field-level issues with paths and leaves the DB untouched', async () => {
    const bad = makeBackup({
      entries: [{ id: 'e9', date: '10.4.2026', type: 'HOLIDAY' as never }],
      shiftTemplates: [{ id: 't1', name: 'x', startTime: '9', endTime: '17:00', unpaidBreakMinutes: 0 }],
    });
    let error: unknown;
    try {
      await importBackup(source, bad, { mode: 'replace' });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BackupValidationError);
    const issues = (error as BackupValidationError).issues;
    expect(issues.some((i) => i.startsWith('entries[0].date:'))).toBe(true);
    expect(issues.some((i) => i.startsWith('entries[0].type:'))).toBe(true);
    expect(issues.some((i) => i.startsWith('shiftTemplates[0].startTime:'))).toBe(true);
    // Nothing was wiped.
    expect(await source.entries.count()).toBe(2);
  });

  it('rejects an unknown mode', async () => {
    await expect(
      importBackup(source, makeBackup(), { mode: 'append' as never }),
    ).rejects.toThrow(/Unknown import mode/);
  });

  it('is atomic: a failing write rolls back the whole import', async () => {
    const target = await openDb();
    await seed(target);
    // Make the last write of the transaction fail.
    const original = target.settings.bulkPut.bind(target.settings);
    target.settings.bulkPut = (() => Promise.reject(new Error('boom'))) as unknown as typeof original;
    await expect(importBackup(target, makeBackup(), { mode: 'replace' })).rejects.toThrow('boom');
    target.settings.bulkPut = original;
    expect(await target.profiles.get('p1')).toEqual(profile);
    expect(await target.entries.count()).toBe(2);
    expect(await target.shiftTemplates.count()).toBe(3);
  });

  it('parseBackup strips unknown properties', () => {
    const parsed = parseBackup({ ...makeBackup(), extra: true, profiles: [{ ...profile, foo: 1 }] });
    expect('extra' in parsed).toBe(false);
    expect('foo' in parsed.profiles[0]).toBe(false);
  });
});

describe('parseBackup: stricter validation (audit P1-10)', () => {
  const makeBackup = (overrides: Partial<BackupFile> = {}): BackupFile => ({
    app: 'kilahti',
    schemaVersion: 1,
    exportedAt: '2026-04-01T10:00:00.000Z',
    profiles: [profile],
    entries: [],
    payPeriods: [],
    shiftTemplates: [],
    settings: {},
    ...overrides,
  });
  const issuesOf = (over: Partial<BackupFile>): string[] => {
    try {
      parseBackup(makeBackup(over));
      return [];
    } catch (e) {
      return (e as BackupValidationError).issues;
    }
  };

  it('rejects a non-positive rate override and negative personal bonuses', () => {
    const issues = issuesOf({ profiles: [{ ...profile, manualBaseRateOverride: -5, personalBonusEur: -1, responsibilityBonusEur: -2 }] });
    expect(issues.some((i) => i.startsWith('profiles[0].manualBaseRateOverride:'))).toBe(true);
    expect(issues.some((i) => i.startsWith('profiles[0].personalBonusEur:'))).toBe(true);
    expect(issues.some((i) => i.startsWith('profiles[0].responsibilityBonusEur:'))).toBe(true);
  });

  it('rejects impossible calendar dates', () => {
    const issues = issuesOf({ entries: [{ id: 'e9', date: '2026-02-31', type: 'SICK_LEAVE' }] });
    expect(issues.some((i) => i.startsWith('entries[0].date:'))).toBe(true);
  });

  it('rejects a pay period that ends before it starts', () => {
    const issues = issuesOf({
      payPeriods: [{ id: 'pp9', profileId: 'p1', start: '2026-03-31', end: '2026-03-01', createdAt: '2026-01-01T00:00:00Z' }],
    });
    expect(issues.some((i) => i.startsWith('payPeriods[0].end:'))).toBe(true);
  });

  it('keeps the income earned earlier this year on a pay period', () => {
    const parsed = parseBackup(
      makeBackup({
        payPeriods: [{ id: 'pp9', profileId: 'p1', start: '2026-03-01', end: '2026-03-31', incomeEarnedBeforePeriod: 5000, createdAt: '2026-01-01T00:00:00Z' }],
      }),
    );
    expect(parsed.payPeriods[0].incomeEarnedBeforePeriod).toBe(5000);
  });
});

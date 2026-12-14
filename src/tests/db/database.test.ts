import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CalendarEntry, UserProfile } from '../../engine/types';
import {
  DEFAULT_SHIFT_TEMPLATES,
  KilahtiDB,
  deleteEntry,
  deletePayPeriod,
  deleteProfile,
  deleteSetting,
  deleteShiftTemplate,
  getDb,
  getEntry,
  getPayPeriod,
  getProfile,
  getSetting,
  listEntriesByType,
  listEntriesInRange,
  listPayPeriods,
  listProfiles,
  listShiftTemplates,
  newId,
  saveProfile,
  savePayPeriod,
  saveShiftTemplate,
  setDb,
  setSetting,
  upsertEntry,
} from '../../db/database';

let counter = 0;
const uniqueName = () => `kilahti-test-db-${Date.now()}-${counter++}`;

const profile: UserProfile = {
  id: 'p1',
  tesId: 'kaupan-tes-2026',
  experienceYears: 3,
  region: 'PKS',
  employmentType: 'HOURLY',
  workingTimeModel: 'GENERAL',
  ageGroup: '18_TO_64',
  taxCard: { baseRate: 0.185 },
};

const shift = (id: string, date: string, start = '07:00'): CalendarEntry => ({
  id,
  date,
  type: 'WORK_SHIFT',
  startIso: `${date}T${start}:00+02:00`,
  endIso: `${date}T15:00:00+02:00`,
  unpaidBreakMinutes: 30,
});

let db: KilahtiDB;

beforeEach(async () => {
  db = new KilahtiDB(uniqueName());
  await db.open();
});

afterEach(async () => {
  db.close();
  await db.delete();
});

describe('KilahtiDB schema', () => {
  it('creates all tables with the expected primary keys and indexes', () => {
    const names = db.tables.map((t) => t.name).sort();
    expect(names).toEqual(['customTes', 'entries', 'payPeriods', 'profiles', 'settings', 'shiftTemplates']);
    expect(db.entries.schema.primKey.name).toBe('id');
    expect(db.entries.schema.indexes.map((i) => i.name).sort()).toEqual(['[profileId+date]', 'date', 'profileId', 'type']);
    expect(db.settings.schema.primKey.name).toBe('key');
  });

  it('seeds default shift templates on first open only', async () => {
    const templates = await listShiftTemplates(db);
    expect(templates.map((t) => t.name)).toEqual([
      'Aamuvuoro 07–15',
      'Iltavuoro 14–22',
      'Yövuoro 22–06',
    ]);
    expect(templates).toEqual(DEFAULT_SHIFT_TEMPLATES.map((t) => ({ ...t })));

    // Delete one, reopen: populate must not run again.
    await deleteShiftTemplate('default-morning', db);
    const name = db.name;
    db.close();
    const reopened = new KilahtiDB(name);
    await reopened.open();
    expect((await listShiftTemplates(reopened)).map((t) => t.id)).toEqual([
      'default-evening',
      'default-night',
    ]);
    reopened.close();
    await db.open();
  });
});

describe('profiles', () => {
  it('saves, reads, lists and updates profiles', async () => {
    await saveProfile(profile, db);
    expect(await getProfile('p1', db)).toEqual(profile);
    await saveProfile({ ...profile, experienceYears: 5 }, db);
    expect((await getProfile('p1', db))?.experienceYears).toBe(5);
    expect(await listProfiles(db)).toHaveLength(1);
  });

  it('generates an id when missing', async () => {
    const { id: _ignored, ...rest } = profile;
    const saved = await saveProfile(rest, db);
    expect(saved.id).toMatch(/.+/);
    expect(await getProfile(saved.id, db)).toEqual(saved);
  });

  it('deleteProfile cascades to pay periods and clears activeProfileId', async () => {
    await saveProfile(profile, db);
    await saveProfile({ ...profile, id: 'p2' }, db);
    await savePayPeriod({ profileId: 'p1', start: '2026-03-01', end: '2026-03-31' }, db);
    await savePayPeriod({ profileId: 'p2', start: '2026-03-01', end: '2026-03-31' }, db);
    await setSetting('activeProfileId', 'p1', db);

    await deleteProfile('p1', db);

    expect(await getProfile('p1', db)).toBeUndefined();
    expect(await listPayPeriods(undefined, db)).toHaveLength(1);
    expect(await getSetting('activeProfileId', db)).toBeUndefined();
  });

  it('deleteProfile keeps activeProfileId when it points elsewhere', async () => {
    await saveProfile(profile, db);
    await setSetting('activeProfileId', 'p2', db);
    await deleteProfile('p1', db);
    expect(await getSetting('activeProfileId', db)).toBe('p2');
  });
});

describe('calendar entries', () => {
  it('lists entries in an inclusive date range, sorted', async () => {
    await upsertEntry(shift('c', '2026-03-31'), db);
    await upsertEntry(shift('a', '2026-03-01', '14:00'), db);
    await upsertEntry(shift('b', '2026-03-01', '06:00'), db);
    await upsertEntry(shift('x', '2026-02-28'), db);
    await upsertEntry(shift('y', '2026-04-01'), db);
    await upsertEntry({ id: 'd', date: '2026-03-15', type: 'SICK_LEAVE', paidHoursOverride: 7.5 }, db);

    const rows = await listEntriesInRange('2026-03-01', '2026-03-31', db);
    expect(rows.map((r) => r.id)).toEqual(['b', 'a', 'd', 'c']);
    expect(await listEntriesInRange('2026-04-01', '2026-03-01', db)).toEqual([]);
  });

  it('upserts (insert + replace) and deletes entries', async () => {
    const created = await upsertEntry({ date: '2026-03-02', type: 'ANNUAL_LEAVE' }, db);
    expect(created.id).toBeTruthy();
    await upsertEntry({ ...created, notes: 'loma' }, db);
    expect((await getEntry(created.id, db))?.notes).toBe('loma');
    expect(await db.entries.count()).toBe(1);
    await deleteEntry(created.id, db);
    expect(await getEntry(created.id, db)).toBeUndefined();
  });

  it('lists entries by type using the type index', async () => {
    await upsertEntry(shift('a', '2026-03-02'), db);
    await upsertEntry({ id: 's', date: '2026-03-01', type: 'SICK_LEAVE' }, db);
    expect((await listEntriesByType('SICK_LEAVE', db)).map((e) => e.id)).toEqual(['s']);
  });
});

describe('pay periods', () => {
  it('saves with generated id/createdAt and lists sorted by start', async () => {
    const march = await savePayPeriod(
      {
        profileId: 'p1',
        start: '2026-03-01',
        end: '2026-03-31',
        employerPayslip: [{ key: 'base', amount: 1234.56, quantity: 80 }],
      },
      db,
    );
    await savePayPeriod({ id: 'feb', profileId: 'p1', start: '2026-02-01', end: '2026-02-28', label: 'Helmikuu' }, db);
    await savePayPeriod({ id: 'other', profileId: 'p2', start: '2026-01-01', end: '2026-01-31' }, db);

    expect(march.id).toBeTruthy();
    expect(Number.isNaN(Date.parse(march.createdAt))).toBe(false);
    expect((await listPayPeriods('p1', db)).map((p) => p.id)).toEqual(['feb', march.id]);
    expect((await listPayPeriods(undefined, db)).map((p) => p.id)).toEqual(['other', 'feb', march.id]);
    expect((await getPayPeriod(march.id, db))?.employerPayslip?.[0].amount).toBe(1234.56);

    await deletePayPeriod('feb', db);
    expect(await getPayPeriod('feb', db)).toBeUndefined();
  });

  it('rejects start after end', async () => {
    await expect(
      savePayPeriod({ profileId: 'p1', start: '2026-03-31', end: '2026-03-01' }, db),
    ).rejects.toThrow(RangeError);
  });
});

describe('shift templates', () => {
  it('saves, lists sorted by start time and deletes', async () => {
    const t = await saveShiftTemplate(
      { name: 'Välivuoro', startTime: '10:00', endTime: '18:00', unpaidBreakMinutes: 30 },
      db,
    );
    const names = (await listShiftTemplates(db)).map((x) => x.name);
    expect(names).toEqual(['Aamuvuoro 07–15', 'Välivuoro', 'Iltavuoro 14–22', 'Yövuoro 22–06']);
    await deleteShiftTemplate(t.id, db);
    expect(await listShiftTemplates(db)).toHaveLength(3);
  });

  it('validates time format and break minutes', async () => {
    await expect(
      saveShiftTemplate({ name: 'x', startTime: '7:00', endTime: '15:00', unpaidBreakMinutes: 0 }, db),
    ).rejects.toThrow(RangeError);
    await expect(
      saveShiftTemplate({ name: 'x', startTime: '07:00', endTime: '24:30', unpaidBreakMinutes: 0 }, db),
    ).rejects.toThrow(RangeError);
    await expect(
      saveShiftTemplate({ name: 'x', startTime: '07:00', endTime: '15:00', unpaidBreakMinutes: -1 }, db),
    ).rejects.toThrow(RangeError);
  });
});

describe('settings', () => {
  it('gets, sets and deletes key/value settings', async () => {
    expect(await getSetting('locale', db)).toBeUndefined();
    await setSetting('locale', 'en', db);
    expect(await getSetting('locale', db)).toBe('en');
    await setSetting('custom.flags', { a: 1 }, db);
    expect(await getSetting('custom.flags', db)).toEqual({ a: 1 });
    await deleteSetting('locale', db);
    expect(await getSetting('locale', db)).toBeUndefined();
  });
});

describe('default instance', () => {
  it('getDb is lazy and injectable via setDb', async () => {
    const injected = new KilahtiDB(uniqueName());
    setDb(injected);
    expect(getDb()).toBe(injected);
    await setSetting('activeProfileId', 'p9');
    expect(await getSetting('activeProfileId')).toBe('p9');
    injected.close();
    await injected.delete();

    setDb(undefined);
    const lazy = getDb();
    expect(lazy.name).toBe('kilahti');
    expect(getDb()).toBe(lazy);
    setDb(undefined);
  });

  it('newId returns unique ids', () => {
    const ids = new Set(Array.from({ length: 50 }, () => newId()));
    expect(ids.size).toBe(50);
  });
});

describe('entry notes (UI actions)', () => {
  it('sets, keeps and clears notes on one entry', async () => {
    const { saveEntryNotes, removeEntry } = await import('../../ui/model/actions');
    const e = shift('n1', '2026-03-02');
    await upsertEntry(e, db);
    await saveEntryNotes(e, '  covered for Anna ', db);
    expect((await getEntry('n1', db))?.notes).toBe('covered for Anna');
    const withNotes = (await getEntry('n1', db))!;
    await saveEntryNotes(withNotes, '', db);
    const cleared = await getEntry('n1', db);
    expect(cleared?.notes).toBeUndefined();
    expect(cleared?.startIso).toBe(e.startIso);
    await removeEntry('n1', db);
    expect(await getEntry('n1', db)).toBeUndefined();
  });
});

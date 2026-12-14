/**
 * Phase 4: entries per person (DB v3), employer payroll and the what-if cost.
 */
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { KilahtiDB, deleteProfile, entriesBetween, listPeople, saveProfile, setSetting } from '../../db/database';
import { getTes } from '../../engine/tes/registry';
import type { CalendarEntry, UserProfile } from '../../engine/types';
import { addPersonProfile, addShifts, defaultProfile, ensureActiveProfile, saveDay, setActiveProfile, templateShift } from '../../ui/model/actions';
import { marginalShiftCost, personPayroll } from '../../ui/model/compute';

let n = 0;
const dbs: Dexie[] = [];
const name = () => `kilahti-phase4-${Date.now()}-${n++}`;
afterEach(async () => {
  for (const d of dbs.splice(0)) {
    d.close();
    await d.delete();
  }
});

describe('entries per person', () => {
  it('migrates v2 entries to the active profile', async () => {
    const dbName = name();
    const old = new Dexie(dbName);
    old.version(1).stores({ profiles: 'id', entries: 'id, date, type', payPeriods: 'id, profileId, start, end', shiftTemplates: 'id, name', settings: 'key' });
    old.version(2).stores({ customTes: 'id' });
    await old.open();
    await old.table('profiles').bulkPut([{ ...defaultProfile(), id: 'me' }, { ...defaultProfile(), id: 'other' }]);
    await old.table('settings').put({ key: 'activeProfileId', value: 'me' });
    await old.table('entries').bulkPut([
      { id: 'a', date: '2026-11-02', type: 'SICK_LEAVE' },
      { id: 'b', date: '2026-11-03', type: 'SICK_LEAVE' },
    ]);
    old.close();

    const db = new KilahtiDB(dbName);
    dbs.push(db);
    await db.open();
    expect(db.verno).toBe(3);
    expect((await db.entries.toArray()).map((e) => e.profileId)).toEqual(['me', 'me']);
    expect((await entriesBetween('me', '2026-11-01', '2026-11-02', db)).map((e) => e.id)).toEqual(['a']);
    expect(await entriesBetween('other', '2026-11-01', '2026-11-30', db)).toEqual([]);
    expect(await entriesBetween('me', '2026-11-30', '2026-11-01', db)).toEqual([]);
  });

  it('writes to the active person and keeps people apart', async () => {
    const db = new KilahtiDB(name());
    dbs.push(db);
    await db.open();
    const { id: me } = await ensureActiveProfile(db);
    const saved = await saveDay('2026-11-02', { type: 'WORK_SHIFT', start: '08:00', end: '16:00', breakMinutes: 0 }, undefined, db);
    expect(saved?.profileId).toBe(me);

    const anna = await addPersonProfile('  Anna ', { ...defaultProfile(), tesId: 'kaupan-tes-2026', region: 'PKS' }, db);
    expect(anna).toMatchObject({ displayName: 'Anna', tesId: 'kaupan-tes-2026', region: 'PKS', experienceYears: 0 });
    const bea = await addPersonProfile('Bea', null, db);
    expect((await listPeople(db)).map((p) => p.displayName ?? 'me')).toEqual(['me', 'Anna', 'Bea']);
    await deleteProfile(bea.id, db);
    await setActiveProfile(anna.id, db);
    // Anna's day is free even though "me" works on it.
    const r = await addShifts([templateShift('2026-11-02', { startTime: '12:00', endTime: '20:00', unpaidBreakMinutes: 0 })], false, db);
    expect(r).toEqual({ added: 1, replaced: 0, skipped: 0 });
    expect((await entriesBetween(anna.id, '2026-11-01', '2026-11-30', db)).map((e) => e.startIso)).toEqual(['2026-11-02T12:00:00+02:00']);

    // An entry without an owner (old backup) goes to the active person.
    await db.entries.put({ id: 'orphan', date: '2026-11-05', type: 'SICK_LEAVE' });
    await ensureActiveProfile(db);
    expect((await db.entries.get('orphan'))?.profileId).toBe(anna.id);

    await deleteProfile(anna.id, db);
    expect(await entriesBetween(anna.id, '2026-11-01', '2026-11-30', db)).toEqual([]);
    expect(await entriesBetween(me, '2026-11-01', '2026-11-30', db)).toHaveLength(1);
    expect(await addPersonProfile('', null, db)).not.toHaveProperty('displayName');
  });

  it('keeps entry options when saving the same type again', async () => {
    const db = new KilahtiDB(name());
    dbs.push(db);
    await db.open();
    const p = await saveProfile({ ...defaultProfile(), id: 'p' }, db);
    await setSetting('activeProfileId', p.id, db);
    const e = (await saveDay('2026-11-02', { type: 'SICK_LEAVE', hours: 8 }, undefined, db))!;
    const again = await saveDay('2026-11-02', { type: 'SICK_LEAVE', hours: 4 }, e, db);
    expect(again).toMatchObject({ id: e.id, profileId: 'p', paidHoursOverride: 4 });
  });
});

describe('employer payroll', () => {
  const tes = getTes('kaupan-tes-2026')!;
  const person = (p: Partial<UserProfile>): UserProfile => ({ ...defaultProfile(), id: 'x', region: 'PKS', ...p });
  const shift = (date: string, from: string, to: string): CalendarEntry => ({ id: `${date}${from}`, date, type: 'WORK_SHIFT', startIso: `${date}T${from}:00+02:00`, endIso: `${date}T${to}:00+02:00` });
  const period = { start: '2027-01-01', end: '2027-01-31' };

  it('adds the employer side costs to the pay', () => {
    // Kaupan myyjä PKS 0 y, 8 h weekday daytime shift.
    const r = personPayroll(person({}), tes, [shift('2027-01-05', '08:00', '16:00')], period, '2027-01-31', '2027-01-04', {});
    expect(r.payslip?.grossPay).toBeGreaterThan(0);
    const g = r.cost!.gross;
    const expected = [0.1766, 0.0187, 0.0026, 0.0047, 0.0006].reduce((s, rate) => s + Math.round(g * rate * 100) / 100, 0);
    expect(r.cost!.sideCosts).toBeCloseTo(expected, 2);
  });

  it('prices one more shift including overtime it triggers', () => {
    const p = person({});
    const week = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'].map((d) => shift(d, '08:00', '16:00'));
    const extraSat = shift('2027-01-09', '08:00', '16:00');
    const fresh = marginalShiftCost(p, tes, [], extraSat, period, '2027-01-31', '2027-01-04', {})!;
    const full = marginalShiftCost(p, tes, week, extraSat, period, '2027-01-31', '2027-01-04', {})!;
    // After a 40-hour week the Saturday shift is weekly overtime, so it costs more.
    expect(full.extraGross).toBeGreaterThan(fresh.extraGross);
    expect(full.extraCost).toBeGreaterThan(full.extraGross);
  });

  it('returns null rows when the calculation fails', () => {
    const bad = personPayroll(person({ tesId: 'nope', jobTitleId: undefined }), undefined, [shift('2027-01-05', '08:00', '16:00')], period, '2027-01-31', '2027-01-04', {});
    expect(bad.cost === null || bad.cost.gross === 0).toBe(true);
  });
});

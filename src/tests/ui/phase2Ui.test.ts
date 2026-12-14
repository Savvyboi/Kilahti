/**
 * Phase 2 UI logic: bulk shifts, rotation, custom TES storage and registry,
 * backups with custom TES, Swedish formatting, printing helpers.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup, serializeBackup } from '../../db/backup';
import { KilahtiDB, deleteCustomTes, listCustomTes, saveCustomTes, upsertEntry, type ShiftTemplate } from '../../db/database';
import { CUSTOM_TES_PREFIX, forkTes, getTes, isCustomTes, listTes, setCustomTes } from '../../engine/tes/registry';
import { parseTes } from '../../engine/tes/schema';
import { escapeHtml } from '../../ui/lib/print';
import { expandRotation } from '../../ui/lib/rotation';
import { fmtDate, fmtMoney, fmtRange, intlLocale, isNordic } from '../../ui/lib/format';
import { numberToInput } from '../../ui/components/ProfileHelpers';
import { addShifts, saveAllowances, savePlannedTimes, templateShift } from '../../ui/model/actions';

let counter = 0;
let db: KilahtiDB;
beforeEach(async () => {
  db = new KilahtiDB(`kilahti-phase2-${Date.now()}-${counter++}`);
  await db.open();
});
afterEach(async () => {
  db.close();
  await db.delete();
  setCustomTes([]);
});

const bundled = () => listTes().find((t) => !isCustomTes(t.id))!;

describe('addShifts', () => {
  it('skips days that already have an entry unless asked to replace them', async () => {
    await upsertEntry({ id: 'old', date: '2026-11-03', type: 'SICK_LEAVE' }, db);
    const tpl = { startTime: '22:00', endTime: '06:00', unpaidBreakMinutes: 30 };
    const shifts = ['2026-11-02', '2026-11-03', '2026-11-04'].map((d) => templateShift(d, tpl));
    expect(shifts[0]).toEqual({ date: '2026-11-02', startIso: '2026-11-02T22:00:00+02:00', endIso: '2026-11-03T06:00:00+02:00', unpaidBreakMinutes: 30 });

    expect(await addShifts(shifts, false, db)).toEqual({ added: 2, replaced: 0, skipped: 1 });
    expect((await db.entries.get('old'))?.type).toBe('SICK_LEAVE');

    const again = await addShifts([templateShift('2026-11-03', tpl)], true, db);
    expect(again).toEqual({ added: 1, replaced: 1, skipped: 0 });
    expect(await db.entries.get('old')).toBeUndefined();
    const day = await db.entries.where('date').equals('2026-11-03').toArray();
    expect(day.map((e) => [e.type, e.unpaidBreakMinutes])).toEqual([['WORK_SHIFT', 30]]);
  });

  it('adds every shift of a day that has two in the input', async () => {
    const r = await addShifts(
      [templateShift('2026-11-05', { startTime: '06:00', endTime: '10:00', unpaidBreakMinutes: 0 }), templateShift('2026-11-05', { startTime: '16:00', endTime: '20:00', unpaidBreakMinutes: 0 })],
      false,
      db,
    );
    expect(r.added).toBe(2);
    expect(await addShifts([], false, db)).toEqual({ added: 0, replaced: 0, skipped: 0 });
  });
});

describe('planned times and allowances', () => {
  it('stores and clears planned roster times and allowances', async () => {
    const entry = { id: 'e', date: '2026-11-02', type: 'WORK_SHIFT' as const, startIso: '2026-11-02T07:00:00+02:00', endIso: '2026-11-02T16:00:00+02:00' };
    await upsertEntry(entry, db);
    await savePlannedTimes(entry, { start: '07:00', end: '15:00' }, db);
    let saved = (await db.entries.get('e'))!;
    expect([saved.plannedStartIso, saved.plannedEndIso]).toEqual(['2026-11-02T07:00:00+02:00', '2026-11-02T15:00:00+02:00']);
    await savePlannedTimes(saved, null, db);
    saved = (await db.entries.get('e'))!;
    expect(saved.plannedStartIso).toBeUndefined();

    await saveAllowances(saved, { km: 42, perDiem: undefined, meals: 0 }, db);
    saved = (await db.entries.get('e'))!;
    expect(saved.allowances).toEqual({ km: 42 });
    await saveAllowances(saved, { km: 0 }, db);
    expect((await db.entries.get('e'))!.allowances).toBeUndefined();
  });
});

describe('expandRotation', () => {
  const tpl = (id: string): ShiftTemplate => ({ id, name: id, startTime: '07:00', endTime: '15:00', unpaidBreakMinutes: 0 });
  it('repeats the pattern from the start date and leaves days off empty', () => {
    const out = expandRotation('2026-11-02', '2026-11-08', ['a', 'b', null], [tpl('a'), tpl('b')]);
    expect(out.map((d) => `${d.date}:${d.template.id}`)).toEqual([
      '2026-11-02:a',
      '2026-11-03:b',
      '2026-11-05:a',
      '2026-11-06:b',
      '2026-11-08:a',
    ]);
  });
  it('skips unknown templates and handles empty input', () => {
    expect(expandRotation('2026-11-02', '2026-11-03', ['zz'], [tpl('a')])).toEqual([]);
    expect(expandRotation('2026-11-02', '2026-11-01', ['a'], [tpl('a')])).toEqual([]);
    expect(expandRotation('2026-11-02', '2026-11-03', [], [tpl('a')])).toEqual([]);
  });
});

describe('custom TES', () => {
  it('forks a bundled TES into a valid, renamed copy', () => {
    const src = bundled();
    const copy = forkTes(src, 'abc123');
    expect(copy.id).toBe(`${CUSTOM_TES_PREFIX}${src.id}-abc123`);
    expect(copy.name.fi).toBe(`${src.name.fi} (oma)`);
    expect(copy.name.en).toBe(`${src.name.en} (own)`);
    expect(copy.sourceNote).toBeUndefined();
    expect(() => parseTes(copy)).not.toThrow();
    // Forking a fork keeps one prefix and swaps the suffix.
    expect(forkTes(copy, 'zzz999').id).toBe(`${CUSTOM_TES_PREFIX}${src.id}-zzz999`);
    // The original is untouched.
    expect(src.vaativuustasot).not.toBe(copy.vaativuustasot);
  });

  it('registers custom TES next to the bundled ones but never over them', () => {
    const src = bundled();
    const copy = forkTes(src, 'abc123');
    const impostor = { ...copy, id: src.id, name: { fi: 'X', en: 'X' } };
    setCustomTes([copy, impostor]);
    expect(isCustomTes(copy.id)).toBe(true);
    expect(getTes(copy.id)).toBe(copy);
    expect(getTes(src.id)).toBe(src);
    expect(isCustomTes(src.id)).toBe(false);
    expect(listTes().filter((t) => t.id === copy.id)).toHaveLength(1);
    setCustomTes([]);
    expect(getTes(copy.id)).toBeUndefined();
  });

  it('is stored in IndexedDB and travels in backups', async () => {
    const copy = forkTes(bundled(), 'abc123');
    await saveCustomTes(copy, db);
    expect((await listCustomTes(db)).map((t) => t.id)).toEqual([copy.id]);

    const backup = await exportBackup(db);
    expect(backup.customTes?.map((t) => t.id)).toEqual([copy.id]);

    const target = new KilahtiDB(`kilahti-phase2-target-${Date.now()}-${counter++}`);
    await target.open();
    try {
      const result = await importBackup(target, JSON.parse(serializeBackup(backup)), { mode: 'replace' });
      expect(result.counts.customTes).toBe(1);
      expect((await listCustomTes(target))[0]).toEqual(copy);
    } finally {
      target.close();
      await target.delete();
    }

    await deleteCustomTes(copy.id, db);
    expect(await listCustomTes(db)).toEqual([]);
  });

  it('rejects a backup whose custom TES is invalid', async () => {
    const backup = await exportBackup(db);
    const bad = { ...backup, customTes: [{ id: 'oma-x', name: { fi: 'X' } }] };
    await expect(importBackup(db, bad, { mode: 'merge' })).rejects.toThrow();
  });
});

describe('Swedish formatting', () => {
  it('uses the Nordic style for sv', () => {
    expect(isNordic('sv')).toBe(true);
    expect(isNordic('en')).toBe(false);
    expect(intlLocale('sv')).toBe('sv-FI');
    expect(fmtMoney(1234.5, 'sv')).toBe('1\u202f234,50');
    expect(fmtMoney(1234.5, 'sv')).toBe(fmtMoney(1234.5, 'fi'));
    expect(fmtDate('2026-11-16', 'sv')).toBe('16.11.2026');
    expect(fmtRange('2026-11-16', '2026-11-29', 'sv')).toBe('16.–29.11.2026');
    expect(numberToInput(12.5, 'sv')).toBe('12,5');
    expect(numberToInput(12.5, 'en')).toBe('12.5');
  });
});

describe('print helpers', () => {
  it('escapes HTML', () => {
    expect(escapeHtml('<b a="1">&</b>')).toBe('&lt;b a=&quot;1&quot;&gt;&amp;&lt;/b&gt;');
  });
});

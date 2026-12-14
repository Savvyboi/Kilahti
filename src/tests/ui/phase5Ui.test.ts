/**
 * Phase 5: demo month, backup reminder, "show the math".
 */
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { KilahtiDB, entriesBetween, getSetting } from '../../db/database';
import { explainLine } from '../../engine/verification';
import { getTes } from '../../engine/tes/registry';
import { backupNudgeDue } from '../../ui/lib/backupNudge';
import { defaultProfile } from '../../ui/model/actions';
import { computeDays, computePeriod } from '../../ui/model/compute';
import { demoShifts, loadDemo } from '../../ui/model/demo';

let db: KilahtiDB | undefined;
afterEach(async () => {
  if (db) {
    db.close();
    await db.delete();
    db = undefined;
  }
});

describe('demo month', () => {
  it('has a Sunday, daily overtime and a night shift past midnight', () => {
    const s = demoShifts('2027-02');
    expect(s).toHaveLength(21);
    expect(s[0].date).toBe('2027-02-01'); // first Monday
    expect(s.some((x) => new Date(`${x.date}T00:00:00Z`).getUTCDay() === 0)).toBe(true);
    expect(s.find((x) => x.startIso.includes('T08:00') && x.endIso.includes('T18:00'))).toBeTruthy();
    const night = s.find((x) => x.startIso.includes('T22:00'))!;
    expect(night.endIso.slice(0, 10)).not.toBe(night.date);
    // A month starting on a Sunday starts the demo on the 2nd.
    expect(demoShifts('2026-11')[0].date).toBe('2026-11-02');
  });

  it('goes to its own person and pays Sunday and overtime', async () => {
    db = new KilahtiDB(`kilahti-phase5-${Date.now()}`);
    await db.open();
    const p = await loadDemo('2027-02', 'Esimerkki', db);
    expect(p.displayName).toBe('Esimerkki');
    expect(await getSetting('activeProfileId', db)).toBe(p.id);
    const entries = await entriesBetween(p.id, '2027-01-01', '2027-03-31', db);
    expect(entries).toHaveLength(21);
    const tes = getTes(p.tesId);
    const period = { start: '2027-02-01', end: '2027-02-28' };
    const days = computeDays(p, tes, entries, period);
    const r = computePeriod(p, tes, entries, period, [], days, 0, '2027-02-01', '2027-02-28');
    const keys = r.payslip!.lines.map((l) => l.key);
    expect(keys).toContain('sunday');
    expect(keys.some((k) => k.startsWith('overtime.'))).toBe(true);

    // Show the math: Sunday pay comes from the one Sunday; overtime is period-level.
    const x = explainLine('sunday', { payslip: r.payslip!, tes, locale: 'fi', days: [...days.values()] });
    expect(x.days).toHaveLength(1);
    expect(x.days[0]).toMatchObject({ date: '2027-02-14', shifts: '10:00–18:00', quantity: 8 });
    expect(x.basis).toMatch(/sunnuntai/);
    const ot = r.payslip!.lines.find((l) => l.key.startsWith('overtime.'))!;
    const y = explainLine(ot.key, { payslip: r.payslip!, tes, locale: 'en', days: [] });
    expect(y.periodLevel).toBe(true);
    expect(explainLine('base', { payslip: r.payslip!, locale: 'sv', days: [] }).basis).toMatch(/^grundlön/);
    expect(defaultProfile().displayName).toBeUndefined();
  });
});

describe('backup reminder', () => {
  it('waits 30 days after first use, a backup or a "later"', () => {
    expect(backupNudgeDue({ today: '2026-12-14', hasData: false })).toBe(false);
    expect(backupNudgeDue({ today: '2026-12-14', hasData: true })).toBe(true);
    expect(backupNudgeDue({ today: '2026-12-14', hasData: true, since: '2026-11-20' })).toBe(false);
    expect(backupNudgeDue({ today: '2026-12-14', hasData: true, since: '2026-11-14' })).toBe(true);
    expect(backupNudgeDue({ today: '2026-12-14', hasData: true, since: '2026-01-01', lastBackupAt: '2026-12-01' })).toBe(false);
    expect(backupNudgeDue({ today: '2026-12-14', hasData: true, since: '2026-01-01', lastBackupAt: '2026-10-01', dismissedAt: '2026-12-10' })).toBe(false);
  });
});

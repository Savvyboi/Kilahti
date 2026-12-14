/**
 * Write operations used by the UI. Thin wrappers over src/db so components
 * never touch Dexie directly.
 */
import {
  adoptOrphanEntries,
  deleteEntry,
  getDb,
  getSetting,
  listPayPeriods,
  newId,
  saveProfile,
  savePayPeriod,
  setSetting,
  upsertEntry,
  type KilahtiDB,
} from '../../db/database';
import type { CalendarEntry, CalendarEntryType, EmployerPayslipLine, UserProfile } from '../../engine/types';
import type { DateRange, PayPeriodConfig } from '../lib/periods';
import { shiftIsoRange } from '../lib/time';

export const DEFAULT_TES_ID = 'kaupan-tes-2026';

export function defaultProfile(): UserProfile {
  return {
    id: newId(),
    tesId: DEFAULT_TES_ID,
    jobTitleId: 'myyja',
    experienceYears: 0,
    region: 'MUU_SUOMI',
    employmentType: 'HOURLY',
    workingTimeModel: 'GENERAL',
    ageGroup: '18_TO_64',
  };
}

/**
 * Make sure there is an active profile. Creates a default one on first run and
 * returns `{ created: true }` so the UI can open the profile sheet.
 */
export async function ensureActiveProfile(db: KilahtiDB = getDb()): Promise<{ id: string; created: boolean }> {
  const activeId = await getSetting('activeProfileId', db);
  if (activeId && (await db.profiles.get(activeId))) {
    await adoptOrphanEntries(activeId, db);
    return { id: activeId, created: false };
  }
  const existing = await db.profiles.toCollection().first();
  if (existing) {
    await setSetting('activeProfileId', existing.id, db);
    await adoptOrphanEntries(existing.id, db);
    return { id: existing.id, created: false };
  }
  const p = await saveProfile(defaultProfile(), db);
  await setSetting('activeProfileId', p.id, db);
  await adoptOrphanEntries(p.id, db);
  return { id: p.id, created: true };
}

/** Make `id` the active profile (employer mode: switch between people). */
export async function setActiveProfile(id: string, db: KilahtiDB = getDb()): Promise<void> {
  await setSetting('activeProfileId', id, db);
}

/** Add another person (employer mode) and return the new profile. */
export async function addPersonProfile(displayName: string, from: UserProfile | null, db: KilahtiDB = getDb()): Promise<UserProfile> {
  const base = defaultProfile();
  const p: UserProfile = {
    ...base,
    displayName: displayName.trim() || undefined,
    ...(from ? { tesId: from.tesId, jobTitleId: from.jobTitleId, vaativuustasoId: from.vaativuustasoId, region: from.region, employmentType: from.employmentType, workingTimeModel: from.workingTimeModel } : {}),
  };
  for (const k of Object.keys(p) as Array<keyof UserProfile>) if (p[k] === undefined) delete p[k];
  return saveProfile(p, db);
}

/** The profile id new entries go to: the existing entry's, else the active profile. */
async function ownerOf(existing: CalendarEntry | undefined, db: KilahtiDB): Promise<string | undefined> {
  return existing?.profileId ?? (await getSetting('activeProfileId', db)) ?? undefined;
}

export async function updateProfile(profile: UserProfile, patch: Partial<UserProfile>, db: KilahtiDB = getDb()): Promise<UserProfile> {
  const next: UserProfile = { ...profile, ...patch };
  // Remove keys explicitly set to undefined so Dexie does not store them.
  for (const k of Object.keys(next) as Array<keyof UserProfile>) if (next[k] === undefined) delete next[k];
  return saveProfile(next, db);
}

export function setPayPeriodConfig(config: PayPeriodConfig, db: KilahtiDB = getDb()): Promise<void> {
  return setSetting('payPeriod', config, db);
}

/** What the Päivä tab edits: one entry per day. */
export type DayDraft =
  | { type: 'OFF' }
  | { type: 'WORK_SHIFT'; start: string; end: string; breakMinutes: number; notes?: string }
  | { type: Exclude<CalendarEntryType, 'WORK_SHIFT'>; hours: number | null; notes?: string };

/**
 * Replace the day's primary entry with `draft` (keeps any additional entries).
 * `OFF` deletes the primary entry. Returns the saved entry, or null for OFF.
 */
export async function saveDay(
  date: string,
  draft: DayDraft,
  existing: CalendarEntry | undefined,
  db: KilahtiDB = getDb(),
): Promise<CalendarEntry | null> {
  if (draft.type === 'OFF') {
    if (existing) await deleteEntry(existing.id, db);
    return null;
  }
  // Options set on the entry (break placement, jakso planning) stay while its type does.
  const kept: Partial<CalendarEntry> = {};
  if (existing?.type === draft.type) {
    for (const k of ENTRY_OPTION_KEYS) if (existing[k] !== undefined) (kept as Record<string, unknown>)[k] = existing[k];
  }
  const profileId = await ownerOf(existing, db);
  const base = { id: existing?.id, ...(profileId ? { profileId } : {}), date, type: draft.type, ...kept, ...(draft.notes ? { notes: draft.notes } : {}) };
  if (draft.type === 'WORK_SHIFT') {
    const { startIso, endIso } = shiftIsoRange(date, draft.start, draft.end);
    return upsertEntry({ ...base, startIso, endIso, unpaidBreakMinutes: Math.max(0, Math.round(draft.breakMinutes)) }, db);
  }
  return upsertEntry({ ...base, ...(draft.hours !== null ? { paidHoursOverride: draft.hours } : {}) }, db);
}

const ENTRY_OPTION_KEYS = ['breakPlacement', 'breakStartTime', 'absencePlanning', 'allowances', 'plannedStartIso', 'plannedEndIso'] as const;
export type EntryOptions = Partial<Pick<CalendarEntry, (typeof ENTRY_OPTION_KEYS)[number]>>;

/** Set (or, with undefined, clear) an entry's break placement / jakso planning options. */
export async function saveEntryOptions(entry: CalendarEntry, patch: EntryOptions, db: KilahtiDB = getDb()): Promise<void> {
  const next: CalendarEntry = { ...entry, ...patch };
  for (const k of ENTRY_OPTION_KEYS) if (next[k] === undefined) delete next[k];
  await upsertEntry(next, db);
}

/** Set or clear the notes on one entry. */
export async function saveEntryNotes(entry: CalendarEntry, notes: string, db: KilahtiDB = getDb()): Promise<void> {
  const trimmed = notes.trim();
  if ((entry.notes ?? '') === trimmed) return;
  const { notes: _old, ...rest } = entry;
  await upsertEntry(trimmed ? { ...rest, notes: trimmed } : rest, db);
}

/** Delete one entry (used for a day's additional entries). */
export async function removeEntry(id: string, db: KilahtiDB = getDb()): Promise<void> {
  await deleteEntry(id, db);
}

/** Save the employer's payslip lines for a period (creates the period record if needed). */
export async function saveEmployerLines(
  profileId: string,
  period: DateRange,
  lines: EmployerPayslipLine[],
  db: KilahtiDB = getDb(),
): Promise<void> {
  const existing = (await listPayPeriods(profileId, db)).find((p) => p.start === period.start && p.end === period.end);
  await savePayPeriod({ ...(existing ?? {}), profileId, start: period.start, end: period.end, employerPayslip: lines }, db);
}

/**
 * Save the income earned earlier this year for a period (null clears it). Used with
 * the tax card's annual income limit.
 */
export async function saveIncomeBeforePeriod(
  profileId: string,
  period: DateRange,
  amount: number | null,
  db: KilahtiDB = getDb(),
): Promise<void> {
  const existing = (await listPayPeriods(profileId, db)).find((p) => p.start === period.start && p.end === period.end);
  const { incomeEarnedBeforePeriod: _old, ...rest } = existing ?? {};
  await savePayPeriod(
    { ...rest, profileId, start: period.start, end: period.end, ...(amount !== null ? { incomeEarnedBeforePeriod: amount } : {}) },
    db,
  );
}

// ---------------------------------------------------------------------------
// Bulk shift entry (rotation brush, calendar import)
// ---------------------------------------------------------------------------

export interface BulkShift {
  date: string;
  startIso: string;
  endIso: string;
  unpaidBreakMinutes?: number;
  notes?: string;
}

export interface BulkResult {
  added: number;
  replaced: number;
  /** Days left alone because they already had an entry. */
  skipped: number;
}

/**
 * Add shifts in one transaction. A day that already has entries is skipped,
 * or with `replace` its entries are deleted first. Several shifts on one day
 * in the input are all added.
 */
export async function addShifts(shifts: BulkShift[], replace: boolean, db: KilahtiDB = getDb()): Promise<BulkResult> {
  const result: BulkResult = { added: 0, replaced: 0, skipped: 0 };
  if (shifts.length === 0) return result;
  const dates = [...new Set(shifts.map((s) => s.date))].sort();
  const profileId = await ownerOf(undefined, db);
  await db.transaction('rw', db.entries, async () => {
    const inRange = await db.entries.where('date').between(dates[0], dates[dates.length - 1], true, true).toArray();
    // Only this person's days count as taken (entries without an owner are the active profile's).
    const existing = inRange.filter((e) => !e.profileId || !profileId || e.profileId === profileId);
    const byDate = new Map<string, CalendarEntry[]>();
    for (const e of existing) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]);
    const cleared = new Set<string>();
    for (const s of shifts) {
      const old = byDate.get(s.date) ?? [];
      if (old.length > 0 && !cleared.has(s.date)) {
        if (!replace) {
          result.skipped += 1;
          continue;
        }
        await db.entries.bulkDelete(old.map((e) => e.id));
        cleared.add(s.date);
        result.replaced += 1;
      }
      await db.entries.put({
        id: newId(),
        ...(profileId ? { profileId } : {}),
        date: s.date,
        type: 'WORK_SHIFT',
        startIso: s.startIso,
        endIso: s.endIso,
        unpaidBreakMinutes: Math.max(0, Math.round(s.unpaidBreakMinutes ?? 0)),
        ...(s.notes ? { notes: s.notes } : {}),
      });
      result.added += 1;
    }
  });
  return result;
}

/** A shift from a template on `date`. */
export function templateShift(date: string, tpl: { startTime: string; endTime: string; unpaidBreakMinutes: number }): BulkShift {
  const { startIso, endIso } = shiftIsoRange(date, tpl.startTime, tpl.endTime);
  return { date, startIso, endIso, unpaidBreakMinutes: tpl.unpaidBreakMinutes };
}

/** Set (or with null clear) the planned roster times of a shift. */
export async function savePlannedTimes(entry: CalendarEntry, planned: { start: string; end: string } | null, db: KilahtiDB = getDb()): Promise<void> {
  const { plannedStartIso: _s, plannedEndIso: _e, ...rest } = entry;
  if (!planned) {
    await upsertEntry(rest, db);
    return;
  }
  const { startIso, endIso } = shiftIsoRange(entry.date, planned.start, planned.end);
  await upsertEntry({ ...rest, plannedStartIso: startIso, plannedEndIso: endIso }, db);
}

/** Set (or with null clear) the tax-free allowances of a shift. */
export async function saveAllowances(entry: CalendarEntry, allowances: CalendarEntry['allowances'] | null, db: KilahtiDB = getDb()): Promise<void> {
  const { allowances: _a, ...rest } = entry;
  const clean = allowances
    ? Object.fromEntries(Object.entries(allowances).filter(([, v]) => v !== undefined && v !== 0 && v !== null))
    : {};
  await upsertEntry(Object.keys(clean).length > 0 ? { ...rest, allowances: clean } : rest, db);
}

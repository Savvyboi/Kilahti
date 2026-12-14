/**
 * Write operations used by the UI. Thin wrappers over src/db so components
 * never touch Dexie directly.
 */
import {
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
  if (activeId && (await db.profiles.get(activeId))) return { id: activeId, created: false };
  const existing = await db.profiles.toCollection().first();
  if (existing) {
    await setSetting('activeProfileId', existing.id, db);
    return { id: existing.id, created: false };
  }
  const p = await saveProfile(defaultProfile(), db);
  await setSetting('activeProfileId', p.id, db);
  return { id: p.id, created: true };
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
  const base = { id: existing?.id, date, type: draft.type, ...kept, ...(draft.notes ? { notes: draft.notes } : {}) };
  if (draft.type === 'WORK_SHIFT') {
    const { startIso, endIso } = shiftIsoRange(date, draft.start, draft.end);
    return upsertEntry({ ...base, startIso, endIso, unpaidBreakMinutes: Math.max(0, Math.round(draft.breakMinutes)) }, db);
  }
  return upsertEntry({ ...base, ...(draft.hours !== null ? { paidHoursOverride: draft.hours } : {}) }, db);
}

const ENTRY_OPTION_KEYS = ['breakPlacement', 'breakStartTime', 'absencePlanning'] as const;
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

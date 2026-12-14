/**
 * Local-first persistence layer (IndexedDB via Dexie).
 *
 * This module is the single source of truth for persisted user data. It is
 * UI-agnostic: no React imports. Every helper accepts an optional `db`
 * argument so tests (or alternative storage back-ends) can inject their own
 * `KilahtiDB` instance; otherwise the lazily created default instance is used.
 */
import Dexie, { type DexieOptions, type EntityTable, type Transaction } from 'dexie';
import type {
  CalendarEntry,
  CalendarEntryType,
  EmployerPayslipLine,
  Locale,
  TesSchema,
  UserProfile,
} from '../engine/types';

// ---------------------------------------------------------------------------
// Record types owned by the persistence layer
// ---------------------------------------------------------------------------

export interface PayPeriod {
  id: string;
  profileId: string;
  /** YYYY-MM-DD, inclusive. */
  start: string;
  /** YYYY-MM-DD, inclusive. */
  end: string;
  label?: string;
  /** Lines the user copied from the employer's payslip, for verification. */
  employerPayslip?: EmployerPayslipLine[];
  /**
   * Income earned earlier in the same calendar year (EUR), entered by the user, so
   * the tax card's annual income limit can switch to the additional rate.
   */
  incomeEarnedBeforePeriod?: number;
  /** ISO 8601 timestamp. */
  createdAt: string;
}

export interface ShiftTemplate {
  id: string;
  name: string;
  /** 'HH:mm' local time (Europe/Helsinki). */
  startTime: string;
  /** 'HH:mm'; if endTime <= startTime the shift wraps past midnight. */
  endTime: string;
  unpaidBreakMinutes: number;
  color?: string;
}

export interface SettingRecord {
  key: string;
  value: unknown;
}

/** Well-known settings with their value types. Unknown keys are `unknown`. */
export interface KnownSettings {
  locale: Locale;
  activeProfileId: string;
}

export type SettingValue<K extends string> = K extends keyof KnownSettings
  ? KnownSettings[K]
  : unknown;

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

export const DEFAULT_DB_NAME = 'kilahti';
export const DB_SCHEMA_VERSION = 3;

/** Seeded into `shiftTemplates` the first time the database is created. */
export const DEFAULT_SHIFT_TEMPLATES: readonly ShiftTemplate[] = Object.freeze([
  { id: 'default-morning', name: 'Aamuvuoro 07–15', startTime: '07:00', endTime: '15:00', unpaidBreakMinutes: 0, color: 'sky' },
  { id: 'default-evening', name: 'Iltavuoro 14–22', startTime: '14:00', endTime: '22:00', unpaidBreakMinutes: 0, color: 'amber' },
  { id: 'default-night', name: 'Yövuoro 22–06', startTime: '22:00', endTime: '06:00', unpaidBreakMinutes: 0, color: 'indigo' },
]);

export class KilahtiDB extends Dexie {
  profiles!: EntityTable<UserProfile, 'id'>;
  entries!: EntityTable<CalendarEntry, 'id'>;
  payPeriods!: EntityTable<PayPeriod, 'id'>;
  shiftTemplates!: EntityTable<ShiftTemplate, 'id'>;
  settings!: EntityTable<SettingRecord, 'key'>;
  /** User-made TES definitions (Oma sopimus), validated with the TES schema. */
  customTes!: EntityTable<TesSchema, 'id'>;

  constructor(name: string = DEFAULT_DB_NAME, options?: DexieOptions) {
    super(name, options);
    this.version(1).stores({
      profiles: 'id',
      entries: 'id, date, type',
      payPeriods: 'id, profileId, start, end',
      shiftTemplates: 'id, name',
      settings: 'key',
    });
    this.version(2).stores({ customTes: 'id' });
    // v3: entries belong to a profile (employer mode keeps several people).
    this.version(3)
      .stores({ entries: 'id, date, type, profileId, [profileId+date]' })
      .upgrade(async (tx) => {
        const active = (await tx.table('settings').get('activeProfileId'))?.value as string | undefined;
        const owner = active ?? (await tx.table('profiles').toCollection().first())?.id;
        if (!owner) return;
        await tx
          .table('entries')
          .filter((e: CalendarEntry) => !e.profileId)
          .modify({ profileId: owner });
      });
    this.on('populate', (tx: Transaction) => {
      // Fire-and-forget is correct here: Dexie waits for the populate tx.
      void tx.table('shiftTemplates').bulkAdd(DEFAULT_SHIFT_TEMPLATES.map((t) => ({ ...t })));
    });
  }
}

let defaultDb: KilahtiDB | undefined;

/** Returns the app-wide database instance, creating it lazily. */
export function getDb(): KilahtiDB {
  defaultDb ??= new KilahtiDB();
  return defaultDb;
}

/** Replace the app-wide instance (dependency injection / tests). */
export function setDb(db: KilahtiDB | undefined): void {
  defaultDb = db;
}

/** Create a new random id (UUID v4 when available). */
export function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

type WithOptionalId<T extends { id: string }> = Omit<T, 'id'> & { id?: string };

// ---------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------

export function getProfile(id: string, db: KilahtiDB = getDb()): Promise<UserProfile | undefined> {
  return db.profiles.get(id);
}

export function listProfiles(db: KilahtiDB = getDb()): Promise<UserProfile[]> {
  return db.profiles.toArray();
}

/** Insert or replace a profile. Generates an id when missing. */
export async function saveProfile(
  profile: WithOptionalId<UserProfile>,
  db: KilahtiDB = getDb(),
): Promise<UserProfile> {
  const record = { ...profile, id: profile.id ?? newId() } as UserProfile;
  await db.profiles.put(record);
  return record;
}

/**
 * Delete a profile together with its pay periods. Clears the
 * `activeProfileId` setting if it pointed to this profile.
 */
/**
 * Profiles in a stable order for the person switcher: unnamed ones (usually
 * the user's own) first, then by name, then by id.
 */
export async function listPeople(db: KilahtiDB = getDb()): Promise<UserProfile[]> {
  const rows = await db.profiles.toArray();
  return rows.sort((a, b) => {
    const an = a.displayName ?? '';
    const bn = b.displayName ?? '';
    if ((an === '') !== (bn === '')) return an === '' ? -1 : 1;
    return an.localeCompare(bn, 'fi') || a.id.localeCompare(b.id);
  });
}

export async function deleteProfile(id: string, db: KilahtiDB = getDb()): Promise<void> {
  await db.transaction('rw', [db.profiles, db.payPeriods, db.settings, db.entries], async () => {
    await db.payPeriods.where('profileId').equals(id).delete();
    await db.entries.where('profileId').equals(id).delete();
    await db.profiles.delete(id);
    const active = await db.settings.get('activeProfileId');
    if (active?.value === id) await db.settings.delete('activeProfileId');
  });
}

// ---------------------------------------------------------------------------
// Calendar entries
// ---------------------------------------------------------------------------

function compareEntries(a: CalendarEntry, b: CalendarEntry): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const as = a.startIso ?? '';
  const bs = b.startIso ?? '';
  if (as !== bs) return as < bs ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Entries whose `date` lies within [start, end] (both inclusive, YYYY-MM-DD),
 * sorted by date, then start time.
 */
export async function listEntriesInRange(
  start: string,
  end: string,
  db: KilahtiDB = getDb(),
): Promise<CalendarEntry[]> {
  if (start > end) return [];
  const rows = await db.entries.where('date').between(start, end, true, true).toArray();
  return rows.sort(compareEntries);
}

/**
 * One profile's entries within [start, end] (inclusive), unsorted. Uses the
 * [profileId+date] index.
 */
export function entriesBetween(profileId: string, start: string, end: string, db: KilahtiDB = getDb()): Promise<CalendarEntry[]> {
  if (start > end) return Promise.resolve([]);
  return db.entries.where('[profileId+date]').between([profileId, start], [profileId, end], true, true).toArray();
}

/** Give entries without a profile to `profileId` (after importing an older backup). */
export async function adoptOrphanEntries(profileId: string, db: KilahtiDB = getDb()): Promise<number> {
  return db.entries.filter((e) => !e.profileId).modify({ profileId });
}

export async function listEntriesByType(
  type: CalendarEntryType,
  db: KilahtiDB = getDb(),
): Promise<CalendarEntry[]> {
  const rows = await db.entries.where('type').equals(type).toArray();
  return rows.sort(compareEntries);
}

export function getEntry(id: string, db: KilahtiDB = getDb()): Promise<CalendarEntry | undefined> {
  return db.entries.get(id);
}

/** Insert or replace a calendar entry. Generates an id when missing. */
export async function upsertEntry(
  entry: WithOptionalId<CalendarEntry>,
  db: KilahtiDB = getDb(),
): Promise<CalendarEntry> {
  const record = { ...entry, id: entry.id ?? newId() } as CalendarEntry;
  await db.entries.put(record);
  return record;
}

export function deleteEntry(id: string, db: KilahtiDB = getDb()): Promise<void> {
  return db.entries.delete(id);
}

// ---------------------------------------------------------------------------
// Pay periods
// ---------------------------------------------------------------------------

/** Pay periods (optionally for one profile), sorted by start date ascending. */
export async function listPayPeriods(profileId?: string, db: KilahtiDB = getDb()): Promise<PayPeriod[]> {
  const rows =
    profileId === undefined
      ? await db.payPeriods.toArray()
      : await db.payPeriods.where('profileId').equals(profileId).toArray();
  return rows.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

export function getPayPeriod(id: string, db: KilahtiDB = getDb()): Promise<PayPeriod | undefined> {
  return db.payPeriods.get(id);
}

/** Insert or replace a pay period. Generates `id` and `createdAt` when missing. */
export async function savePayPeriod(
  period: Omit<PayPeriod, 'id' | 'createdAt'> & { id?: string; createdAt?: string },
  db: KilahtiDB = getDb(),
): Promise<PayPeriod> {
  if (period.start > period.end) {
    throw new RangeError(`Pay period start (${period.start}) is after end (${period.end})`);
  }
  const record: PayPeriod = {
    ...period,
    id: period.id ?? newId(),
    createdAt: period.createdAt ?? new Date().toISOString(),
  };
  await db.payPeriods.put(record);
  return record;
}

export function deletePayPeriod(id: string, db: KilahtiDB = getDb()): Promise<void> {
  return db.payPeriods.delete(id);
}

// ---------------------------------------------------------------------------
// Shift templates
// ---------------------------------------------------------------------------

export async function listShiftTemplates(db: KilahtiDB = getDb()): Promise<ShiftTemplate[]> {
  const rows = await db.shiftTemplates.toArray();
  return rows.sort((a, b) => a.startTime.localeCompare(b.startTime) || a.name.localeCompare(b.name));
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Insert or replace a shift template. Generates an id when missing. */
export async function saveShiftTemplate(
  template: WithOptionalId<ShiftTemplate>,
  db: KilahtiDB = getDb(),
): Promise<ShiftTemplate> {
  if (!HHMM.test(template.startTime) || !HHMM.test(template.endTime)) {
    throw new RangeError('Shift template times must be in HH:mm format');
  }
  if (!Number.isFinite(template.unpaidBreakMinutes) || template.unpaidBreakMinutes < 0) {
    throw new RangeError('unpaidBreakMinutes must be a non-negative number');
  }
  const record = { ...template, id: template.id ?? newId() } as ShiftTemplate;
  await db.shiftTemplates.put(record);
  return record;
}

export function deleteShiftTemplate(id: string, db: KilahtiDB = getDb()): Promise<void> {
  return db.shiftTemplates.delete(id);
}

// ---------------------------------------------------------------------------
// Settings (key/value)
// ---------------------------------------------------------------------------

export async function getSetting<K extends string>(
  key: K,
  db: KilahtiDB = getDb(),
): Promise<SettingValue<K> | undefined> {
  const row = await db.settings.get(key);
  return row?.value as SettingValue<K> | undefined;
}

export async function setSetting<K extends string>(
  key: K,
  value: SettingValue<K>,
  db: KilahtiDB = getDb(),
): Promise<void> {
  await db.settings.put({ key, value });
}

export function deleteSetting(key: string, db: KilahtiDB = getDb()): Promise<void> {
  return db.settings.delete(key);
}

// ---------------------------------------------------------------------------
// Custom TES (Oma sopimus)
// ---------------------------------------------------------------------------

export async function listCustomTes(db: KilahtiDB = getDb()): Promise<TesSchema[]> {
  const rows = await db.customTes.toArray();
  return rows.sort((a, b) => a.name.fi.localeCompare(b.name.fi, 'fi'));
}

/** Insert or replace a custom TES. The caller validates it with `parseTes` first. */
export async function saveCustomTes(tes: TesSchema, db: KilahtiDB = getDb()): Promise<TesSchema> {
  await db.customTes.put(tes);
  return tes;
}

export function deleteCustomTes(id: string, db: KilahtiDB = getDb()): Promise<void> {
  return db.customTes.delete(id);
}

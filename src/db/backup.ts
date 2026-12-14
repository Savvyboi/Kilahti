/**
 * JSON backup export/import for all locally stored data.
 * Import is validated with Zod and applied atomically in one Dexie transaction.
 */
import { z } from 'zod';
import { isValidIsoDate } from '../engine/isoDate';
import { TesSchemaZ } from '../engine/tes/schema';
import type { CalendarEntry, TesSchema, UserProfile } from '../engine/types';
import type { KilahtiDB, PayPeriod, ShiftTemplate } from './database';

export const BACKUP_APP_ID = 'kilahti';
export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  /** ISO 8601 timestamp. */
  exportedAt: string;
  profiles: UserProfile[];
  entries: CalendarEntry[];
  payPeriods: PayPeriod[];
  shiftTemplates: ShiftTemplate[];
  settings: Record<string, unknown>;
  /** User-made TES definitions (Oma sopimus). Optional: older backups have none. */
  customTes?: TesSchema[];
}

export type ImportMode = 'replace' | 'merge';

export interface ImportResult {
  mode: ImportMode;
  counts: { profiles: number; entries: number; payPeriods: number; shiftTemplates: number; settings: number; customTes: number };
}

/** Thrown when a backup cannot be imported. `issues` holds readable messages. */
export class BackupValidationError extends Error {
  readonly issues: string[];
  constructor(message: string, issues: string[] = []) {
    super(issues.length ? `${message}\n${issues.map((i) => `  - ${i}`).join('\n')}` : message);
    this.name = 'BackupValidationError';
    this.issues = issues;
  }
}

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const isoDate = z.string().refine(isValidIsoDate, 'Expected a real date in YYYY-MM-DD format');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected time in HH:mm format');
const money = z.number();
const fraction = z.number().min(0).max(1);
const nonNegative = z.number().min(0);

const taxCardSchema = z.object({
  baseRate: fraction,
  additionalRate: fraction.optional(),
  annualIncomeLimit: nonNegative.optional(),
});

export const userProfileSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().max(80).optional(),
  tesId: z.string().min(1),
  jobTitleId: z.string().optional(),
  vaativuustasoId: z.string().optional(),
  experienceYears: nonNegative,
  region: z.enum(['PKS', 'MUU_SUOMI', 'KL_1', 'KL_2']),
  employmentType: z.enum(['HOURLY', 'MONTHLY']),
  manualBaseRateOverride: z.number().positive().optional(),
  personalBonusEur: nonNegative.optional(),
  responsibilityBonusEur: nonNegative.optional(),
  workingTimeModel: z.enum(['GENERAL', 'PERIOD_2W', 'PERIOD_3W']),
  ageGroup: z.enum(['UNDER_17', 'UNDER_18', '18_TO_64', '65_PLUS', 'OVER_TYEL_AGE']),
  birthDate: isoDate.optional(),
  ktaHourlyRate: z.number().positive().optional(),
  employmentStartDate: isoDate.optional(),
  jaksoStartDate: isoDate.optional(),
  taxCard: taxCardSchema.optional(),
  unionFeeRate: fraction.optional(),
  unionFeeFixedEur: nonNegative.optional(),
  fringeBenefits: z.array(z.object({ kind: z.enum(['LUNCH', 'PHONE', 'BIKE', 'OTHER']), monthlyValue: nonNegative })).optional(),
  commute: z.object({ kmOneWay: nonNegative, publicTransportTripEur: nonNegative.optional(), carAlways: z.boolean().optional() }).optional(),
  milestones: z
    .object({ experienceNextYearDate: isoDate.optional(), contractMinWeeklyHours: nonNegative.optional(), lastHoursReviewDate: isoDate.optional() })
    .optional(),
  otherPayByMonth: z.record(z.string().regex(/^\d{4}-\d{2}$/), nonNegative).optional(),
  timeBank: z.array(z.object({ id: z.string().min(1), date: isoDate, hours: z.number().finite(), note: z.string().optional() })).optional(),
}) satisfies z.ZodType<UserProfile>;

export const calendarEntrySchema = z.object({
  id: z.string().min(1),
  profileId: z.string().min(1).optional(),
  date: isoDate,
  type: z.enum(['WORK_SHIFT', 'SICK_LEAVE', 'ANNUAL_LEAVE', 'PAID_ABSENCE', 'UNPAID_LEAVE']),
  startIso: z.string().optional(),
  endIso: z.string().optional(),
  plannedStartIso: z.string().optional(),
  plannedEndIso: z.string().optional(),
  unpaidBreakMinutes: nonNegative.optional(),
  breakPlacement: z.enum(['AUTO', 'START', 'MIDDLE', 'END', 'AT']).optional(),
  breakStartTime: hhmm.optional(),
  absencePlanning: z.enum(['PLANNED', 'UNPLANNED']).optional(),
  allowances: z
    .object({
      km: nonNegative.optional(),
      perDiem: z.enum(['PARTIAL', 'FULL']).optional(),
      meals: z.number().int().min(0).max(2).optional(),
    })
    .optional(),
  paidHoursOverride: nonNegative.optional(),
  notes: z.string().optional(),
}) satisfies z.ZodType<CalendarEntry>;

const employerPayslipLineSchema = z.object({
  key: z.string().min(1),
  label: z.string().optional(),
  amount: money,
  quantity: z.number().optional(),
});

export const payPeriodSchema = z.object({
  id: z.string().min(1),
  profileId: z.string().min(1),
  start: isoDate,
  end: isoDate,
  label: z.string().optional(),
  employerPayslip: z.array(employerPayslipLineSchema).optional(),
  incomeEarnedBeforePeriod: nonNegative.optional(),
  createdAt: z.string().min(1),
})
  .refine((p) => p.start <= p.end, { message: 'Pay period start must be on or before its end', path: ['end'] }) satisfies z.ZodType<PayPeriod>;

export const shiftTemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  startTime: hhmm,
  endTime: hhmm,
  unpaidBreakMinutes: nonNegative,
  color: z.string().optional(),
}) satisfies z.ZodType<ShiftTemplate>;

export const backupFileSchema = z.object({
  app: z.literal(BACKUP_APP_ID),
  schemaVersion: z.literal(BACKUP_SCHEMA_VERSION),
  exportedAt: z.string(),
  profiles: z.array(userProfileSchema),
  entries: z.array(calendarEntrySchema),
  payPeriods: z.array(payPeriodSchema),
  shiftTemplates: z.array(shiftTemplateSchema),
  settings: z.record(z.string(), z.unknown()),
  customTes: z.array(TesSchemaZ).optional(),
});

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export async function exportBackup(db: KilahtiDB): Promise<BackupFile> {
  return db.transaction(
    'r',
    [db.profiles, db.entries, db.payPeriods, db.shiftTemplates, db.settings, db.customTes],
    async () => {
      const [profiles, entries, payPeriods, shiftTemplates, settingRows, customTes] = await Promise.all([
        db.profiles.toArray(),
        db.entries.orderBy('date').toArray(),
        db.payPeriods.toArray(),
        db.shiftTemplates.toArray(),
        db.settings.toArray(),
        db.customTes.toArray(),
      ]);
      const settings: Record<string, unknown> = {};
      for (const row of settingRows) settings[row.key] = row.value;
      return {
        app: BACKUP_APP_ID,
        schemaVersion: BACKUP_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        profiles,
        entries,
        payPeriods,
        shiftTemplates,
        settings,
        ...(customTes.length > 0 ? { customTes } : {}),
      } satisfies BackupFile;
    },
  );
}

/** Serialise a backup for download (pretty-printed JSON). */
export function serializeBackup(backup: BackupFile): string {
  return JSON.stringify(backup, null, 2);
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

function formatPath(path: ReadonlyArray<PropertyKey>): string {
  if (path.length === 0) return '(root)';
  return path
    .map((p, i) => (typeof p === 'number' ? `[${p}]` : `${i === 0 ? '' : '.'}${String(p)}`))
    .join('');
}

/** Validate unknown input (object or JSON string) as a backup file. */
export function parseBackup(json: unknown): BackupFile {
  let data = json;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      throw new BackupValidationError('Backup file is not valid JSON.');
    }
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new BackupValidationError('Backup file must be a JSON object.');
  }
  const header = data as { app?: unknown; schemaVersion?: unknown };
  if (header.app !== BACKUP_APP_ID) {
    throw new BackupValidationError(
      `Not a Kilahti backup file (expected app "${BACKUP_APP_ID}", got ${JSON.stringify(header.app) ?? 'nothing'}).`,
    );
  }
  if (header.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    const got = header.schemaVersion;
    const hint =
      typeof got === 'number' && got > BACKUP_SCHEMA_VERSION
        ? ' The backup was made with a newer version of Kilahti; please update the app.'
        : '';
    throw new BackupValidationError(
      `Unsupported backup schema version ${JSON.stringify(got) ?? 'nothing'} (supported: ${BACKUP_SCHEMA_VERSION}).${hint}`,
    );
  }
  const result = backupFileSchema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => `${formatPath(issue.path)}: ${issue.message}`);
    throw new BackupValidationError('Backup file is invalid.', issues);
  }
  return result.data as BackupFile;
}

/**
 * Import a backup. `replace` wipes all tables first; `merge` upserts by id
 * (records in the backup win on conflict, settings are overwritten per key).
 * Validation happens before any write; writes happen in a single transaction.
 */
export async function importBackup(
  db: KilahtiDB,
  json: unknown,
  { mode }: { mode: ImportMode },
): Promise<ImportResult> {
  if (mode !== 'replace' && mode !== 'merge') {
    throw new BackupValidationError(`Unknown import mode ${JSON.stringify(mode)}.`);
  }
  const backup = parseBackup(json);
  const settingRows = Object.entries(backup.settings).map(([key, value]) => ({ key, value }));

  await db.transaction(
    'rw',
    [db.profiles, db.entries, db.payPeriods, db.shiftTemplates, db.settings, db.customTes],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.profiles.clear(),
          db.entries.clear(),
          db.payPeriods.clear(),
          db.shiftTemplates.clear(),
          db.settings.clear(),
          db.customTes.clear(),
        ]);
      }
      if (backup.customTes) await db.customTes.bulkPut(backup.customTes);
      await db.profiles.bulkPut(backup.profiles);
      await db.entries.bulkPut(backup.entries);
      await db.payPeriods.bulkPut(backup.payPeriods);
      await db.shiftTemplates.bulkPut(backup.shiftTemplates);
      await db.settings.bulkPut(settingRows);
    },
  );

  return {
    mode,
    counts: {
      profiles: backup.profiles.length,
      entries: backup.entries.length,
      payPeriods: backup.payPeriods.length,
      shiftTemplates: backup.shiftTemplates.length,
      settings: settingRows.length,
      customTes: backup.customTes?.length ?? 0,
    },
  };
}

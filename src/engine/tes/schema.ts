/**
 * Zod schema for TES (työehtosopimus) JSON files.
 *
 * The schema mirrors the `TesSchema` interface in `../types.ts` exactly; a
 * compile-time check at the bottom of this file guarantees that the inferred
 * type and the interface stay assignable in both directions.
 *
 * All objects are strict (unknown keys are rejected). Cross-field rules
 * (unique ids, region coverage, tier ordering, date order, ...) are enforced
 * in a single `superRefine` so that every issue carries a precise path.
 */
import { z } from 'zod';
import { isValidIsoDate } from '../isoDate';
import type { TesSchema } from '../types';

const REGIONS = ['PKS', 'MUU_SUOMI', 'KL_1', 'KL_2'] as const;

/** 'HH:mm' between 00:00 and 24:00 inclusive. */
const TIME_RE = /^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/;

const IsoDateZ = z.string().refine(isValidIsoDate, { message: 'Expected a valid date YYYY-MM-DD' });
const TimeZ = z.string().regex(TIME_RE, { message: "Expected time 'HH:mm' between 00:00 and 24:00" });
const NonEmpty = z.string().trim().min(1);
const PositiveNum = z.number().finite().positive();
const NonNegNum = z.number().finite().nonnegative();
const RateRecordZ = z.record(z.string(), PositiveNum);

export const RegionZ = z.enum(REGIONS);

export const LocalizedTextZ = z.strictObject({
  fi: NonEmpty,
  en: NonEmpty,
  sv: NonEmpty.optional(),
});

export const JobTitleZ = z.strictObject({
  id: NonEmpty,
  fi: NonEmpty,
  en: NonEmpty,
  sv: NonEmpty.optional(),
});

export const PayTableTierZ = z.strictObject({
  minYears: NonNegNum,
  ratesByRegion: RateRecordZ,
});

export const VaativuustasoConfigZ = z.strictObject({
  id: NonEmpty,
  label: LocalizedTextZ,
  jobTitles: z.array(JobTitleZ),
  unit: z.enum(['HOURLY', 'MONTHLY']),
  tiers: z.array(PayTableTierZ).min(1),
});

export const BonusRuleZ = z.strictObject({
  id: NonEmpty,
  nameKey: NonEmpty,
  daysOfWeek: z.array(z.number().int().min(1).max(7)),
  startTime: TimeZ,
  endTime: TimeZ,
  type: z.enum(['FIXED_EUR', 'PERCENTAGE']),
  valueByRegion: RateRecordZ,
  appliesOnPublicHoliday: z.boolean(),
  excludeOnPublicHoliday: z.boolean().optional(),
  includeInOvertimeBase: z.boolean().optional(),
});

export const OvertimeRulesZ = z.strictObject({
  dailyThresholdHours: PositiveNum,
  dailyFirstTierHours: NonNegNum,
  dailyFirstTierMultiplier: NonNegNum,
  dailySecondTierMultiplier: NonNegNum,
  weeklyThresholdHours: PositiveNum,
  weeklyMultiplier: NonNegNum,
  period2wThresholdHours: PositiveNum.optional(),
  period3wThresholdHours: PositiveNum.optional(),
  periodFirstTierHours: NonNegNum.optional(),
  period2wFirstTierHours: NonNegNum.optional(),
  period3wFirstTierHours: NonNegNum.optional(),
  periodFirstTierMultiplier: NonNegNum.optional(),
  periodSecondTierMultiplier: NonNegNum.optional(),
  periodPlannedAbsenceHoursPerWeekday: NonNegNum.optional(),
});

export const SickLeaveRulesZ = z.strictObject({
  fullPayDaysByEmploymentMonths: z
    .array(z.strictObject({ minMonths: NonNegNum, days: NonNegNum }))
    .min(1),
  waitingDayIfEmploymentUnderMonths: NonNegNum,
});

export const PayTableSliceZ = z.strictObject({
  validFrom: IsoDateZ,
  validTo: IsoDateZ,
  vaativuustasot: z.array(VaativuustasoConfigZ).min(1),
});

const TesObjectZ = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'TES id must be kebab-case (a-z, 0-9, -)',
  }),
  name: LocalizedTextZ,
  union: NonEmpty,
  industry: NonEmpty.optional(),
  validFrom: IsoDateZ,
  validTo: IsoDateZ,
  sourceNote: z.string().optional(),
  standardWeeklyHours: PositiveNum,
  monthlyToHourlyDivisor: PositiveNum,
  sundayMultiplier: NonNegNum,
  regions: z.array(RegionZ).min(1),
  vaativuustasot: z.array(VaativuustasoConfigZ).min(1),
  bonusRules: z.array(BonusRuleZ),
  overtime: OvertimeRulesZ,
  sickLeave: SickLeaveRulesZ.optional(),
  lomarahaRate: NonNegNum.optional(),
  dataQuality: z.enum(['partial', 'estimated']).optional(),
  defaultWorkingTimeModel: z.enum(['GENERAL', 'PERIOD_2W', 'PERIOD_3W']).optional(),
  payTables: z.array(PayTableSliceZ).optional(),
  midweekHolidayCompensation: z.boolean().optional(),
});

type TesObject = z.infer<typeof TesObjectZ>;
type Ctx = z.RefinementCtx;
type Path = Array<string | number>;

function issue(ctx: Ctx, path: Path, message: string): void {
  ctx.addIssue({ code: 'custom', path, message });
}

function checkUnique(ctx: Ctx, ids: Array<{ id: string; path: Path }>, what: string): void {
  const seen = new Map<string, Path>();
  for (const { id, path } of ids) {
    if (seen.has(id)) issue(ctx, path, `Duplicate ${what} id '${id}'`);
    else seen.set(id, path);
  }
}

function checkRegionCoverage(
  ctx: Ctx,
  regions: readonly string[],
  values: Record<string, number>,
  path: Path,
): void {
  for (const r of regions) {
    if (!(r in values)) issue(ctx, [...path, r], `Missing value for region '${r}'`);
  }
  for (const k of Object.keys(values)) {
    if (!regions.includes(k)) issue(ctx, [...path, k], `Region '${k}' is not listed in TES regions`);
  }
}

function refineTes(tes: TesObject, ctx: Ctx): void {
  if (tes.validFrom > tes.validTo) {
    issue(ctx, ['validTo'], `validFrom (${tes.validFrom}) must be on or before validTo (${tes.validTo})`);
  }

  checkUnique(
    ctx,
    tes.regions.map((id, i) => ({ id, path: ['regions', i] })),
    'region',
  );

  checkUnique(
    ctx,
    tes.vaativuustasot.map((v, i) => ({ id: v.id, path: ['vaativuustasot', i, 'id'] })),
    'vaativuustaso',
  );

  checkUnique(
    ctx,
    tes.vaativuustasot.flatMap((v, vi) =>
      v.jobTitles.map((j, ji) => ({ id: j.id, path: ['vaativuustasot', vi, 'jobTitles', ji, 'id'] })),
    ),
    'job title',
  );

  const checkTiers = (v: TesObject['vaativuustasot'][number], base: Path) => {
    if (v.tiers.length > 0 && v.tiers[0].minYears !== 0) {
      issue(ctx, [...base, 0, 'minYears'], `First tier of '${v.id}' must have minYears 0`);
    }
    v.tiers.forEach((t, ti) => {
      if (ti > 0 && t.minYears <= v.tiers[ti - 1].minYears) {
        issue(ctx, [...base, ti, 'minYears'], `Tiers of '${v.id}' must be sorted strictly ascending by minYears`);
      }
      checkRegionCoverage(ctx, tes.regions, t.ratesByRegion, [...base, ti, 'ratesByRegion']);
    });
  };
  tes.vaativuustasot.forEach((v, vi) => checkTiers(v, ['vaativuustasot', vi, 'tiers']));

  const mainIds = new Set(tes.vaativuustasot.map((v) => v.id));
  const slices = tes.payTables ?? [];
  slices.forEach((slice, si) => {
    const base: Path = ['payTables', si];
    if (slice.validFrom > slice.validTo) {
      issue(ctx, [...base, 'validTo'], `validFrom (${slice.validFrom}) must be on or before validTo (${slice.validTo})`);
    }
    slices.forEach((other, oi) => {
      if (oi > si && slice.validFrom <= other.validTo && other.validFrom <= slice.validTo) {
        issue(ctx, ['payTables', oi, 'validFrom'], `Pay table ${oi} overlaps pay table ${si}`);
      }
    });
    checkUnique(
      ctx,
      slice.vaativuustasot.map((v, i) => ({ id: v.id, path: [...base, 'vaativuustasot', i, 'id'] })),
      'vaativuustaso',
    );
    slice.vaativuustasot.forEach((v, vi) => {
      if (!mainIds.has(v.id)) issue(ctx, [...base, 'vaativuustasot', vi, 'id'], `Vaativuustaso '${v.id}' is not in the main pay table`);
      checkTiers(v, [...base, 'vaativuustasot', vi, 'tiers']);
    });
  });

  checkUnique(
    ctx,
    tes.bonusRules.map((b, i) => ({ id: b.id, path: ['bonusRules', i, 'id'] })),
    'bonus rule',
  );

  tes.bonusRules.forEach((b, bi) => {
    const base: Path = ['bonusRules', bi];
    if (b.startTime === '24:00') issue(ctx, [...base, 'startTime'], 'startTime cannot be 24:00');
    if (new Set(b.daysOfWeek).size !== b.daysOfWeek.length) {
      issue(ctx, [...base, 'daysOfWeek'], 'daysOfWeek contains duplicates');
    }
    if (b.daysOfWeek.length === 0 && !b.appliesOnPublicHoliday) {
      issue(ctx, [...base, 'daysOfWeek'], 'daysOfWeek is empty and the rule does not apply on public holidays');
    }
    if (b.appliesOnPublicHoliday && b.excludeOnPublicHoliday) {
      issue(ctx, [...base, 'excludeOnPublicHoliday'], 'appliesOnPublicHoliday and excludeOnPublicHoliday are mutually exclusive');
    }
    // Both FIXED_EUR and PERCENTAGE rules need a value for every TES region.
    checkRegionCoverage(ctx, tes.regions, b.valueByRegion, [...base, 'valueByRegion']);
  });

  const ot = tes.overtime;
  if (tes.defaultWorkingTimeModel === 'PERIOD_2W' && ot.period2wThresholdHours === undefined) {
    issue(ctx, ['defaultWorkingTimeModel'], 'PERIOD_2W default needs overtime.period2wThresholdHours');
  }
  if (tes.defaultWorkingTimeModel === 'PERIOD_3W' && ot.period3wThresholdHours === undefined) {
    issue(ctx, ['defaultWorkingTimeModel'], 'PERIOD_3W default needs overtime.period3wThresholdHours');
  }

  const sick = tes.sickLeave?.fullPayDaysByEmploymentMonths;
  sick?.forEach((s, i) => {
    if (i > 0 && s.minMonths <= sick[i - 1].minMonths) {
      issue(
        ctx,
        ['sickLeave', 'fullPayDaysByEmploymentMonths', i, 'minMonths'],
        'Sick leave steps must be sorted strictly ascending by minMonths',
      );
    }
  });
}

export const TesSchemaZ = TesObjectZ.superRefine(refineTes);

// ---------------------------------------------------------------------------
// Compile-time check: inferred type <-> TesSchema interface, both directions.
// ---------------------------------------------------------------------------
type InferredTes = z.infer<typeof TesSchemaZ>;
type AssertAssignable<_From extends To, To> = true;
export type _TesSchemaInferredToInterface = AssertAssignable<InferredTes, TesSchema>;
export type _TesSchemaInterfaceToInferred = AssertAssignable<TesSchema, InferredTes>;

/** Format Zod issues as a readable multi-line message. */
export function formatTesIssues(error: z.ZodError, label = 'TES'): string {
  const lines = error.issues.map((i) => {
    const path = i.path.length ? i.path.map(String).join('.') : '(root)';
    return `  - ${path}: ${i.message}`;
  });
  return `Invalid ${label} (${error.issues.length} issue${error.issues.length === 1 ? '' : 's'}):\n${lines.join('\n')}`;
}

/**
 * Validate an unknown JSON value as a TES definition.
 * @throws Error with a readable list of all validation issues.
 */
export function parseTes(json: unknown, label?: string): TesSchema {
  const result = TesSchemaZ.safeParse(json);
  if (!result.success) {
    const id =
      label ??
      (json && typeof json === 'object' && typeof (json as { id?: unknown }).id === 'string'
        ? `TES '${(json as { id: string }).id}'`
        : 'TES');
    throw new Error(formatTesIssues(result.error, id));
  }
  return result.data;
}

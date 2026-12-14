/**
 * Resolves a user's base pay rate from a TES pay table (palkkataulukko),
 * a manual override, and personal modifiers.
 *
 * Rules:
 * - Vaativuustaso: `profile.vaativuustasoId` if set, otherwise the one whose
 *   job titles contain `profile.jobTitleId`.
 * - Tier: the highest tier with `minYears <= profile.experienceYears`.
 * - Region: see `resolveRegionValue` (exact key, alias PKS <-> KL_1 and
 *   MUU_SUOMI <-> KL_2, then the TES's only region).
 * - `manualBaseRateOverride` replaces the TES minimum (source 'OVERRIDE');
 *   the TES minimum is still reported when it can be resolved.
 * - effectiveRate = (override ?? tesMinimum) + personalBonusEur + responsibilityBonusEur.
 * - hourlyRate = effectiveRate (HOURLY) or effectiveRate / divisor (MONTHLY),
 *   where divisor = tes.monthlyToHourlyDivisor, or DEFAULT_MONTHLY_TO_HOURLY_DIVISOR
 *   (160 h) when no TES is available (custom profile with a monthly override).
 * - unit: always `profile.employmentType` (the user's choice). When the TES table is
 *   in the other unit, the TES minimum is converted with the divisor
 *   (MONTHLY -> HOURLY: rate / divisor; HOURLY -> MONTHLY: rate * divisor), and
 *   `manualBaseRateOverride` is read in the profile's unit.
 * - Pay table versions: when `onDate` is given and one of `tes.payTables` covers
 *   it, that slice's vaativuustaso (same id) is used instead of the main table's.
 *   The job title is still looked up in the main table.
 */
import { dec, toEur } from './money';
import { resolveRegionValue } from './regions';
import type {
  ResolvedBaseRate,
  TesSchema,
  UserProfile,
  VaativuustasoConfig,
} from './types';

/** Fallback divisor (h/month) used for MONTHLY pay when no TES is given. */
export const DEFAULT_MONTHLY_TO_HOURLY_DIVISOR = 160;

interface TesResolution {
  vaativuustaso: VaativuustasoConfig;
  tierMinYears: number;
  rate: number;
}

type Attempt = { ok: true; value: TesResolution } | { ok: false; error: string };

/** The pay table slice of `tes` that covers `date`, if any. */
export function payTableSliceOn(tes: TesSchema, date: string | undefined) {
  if (!date) return undefined;
  return tes.payTables?.find((s) => s.validFrom <= date && date <= s.validTo);
}

/**
 * Dates in [start, end] on which the pay table changes (the first day of each
 * slice that starts inside the range, and the day after each slice that ends
 * inside it). Sorted, without `start` itself.
 */
export function payTableChangeDates(tes: TesSchema | undefined, start: string, end: string): string[] {
  if (!tes?.payTables?.length) return [];
  const out = new Set<string>();
  for (const s of tes.payTables) {
    if (s.validFrom > start && s.validFrom <= end) out.add(s.validFrom);
    const after = new Date(`${s.validTo}T00:00:00Z`);
    after.setUTCDate(after.getUTCDate() + 1);
    const next = after.toISOString().slice(0, 10);
    if (next > start && next <= end) out.add(next);
  }
  return [...out].sort();
}

/** The profile's pay group and tier on `onDate`, or null when the TES has no rate for it. */
export function resolveTier(profile: UserProfile, tes: TesSchema | undefined, onDate?: string) {
  const a = resolveFromTes(profile, tes, onDate);
  return a.ok ? a.value : null;
}

function resolveFromTes(profile: UserProfile, tes: TesSchema | undefined, onDate?: string): Attempt {
  if (!tes) return { ok: false, error: `No TES definition available for '${profile.tesId}'` };

  let vt: VaativuustasoConfig | undefined;
  if (profile.vaativuustasoId) {
    vt = tes.vaativuustasot.find((v) => v.id === profile.vaativuustasoId);
    if (!vt) {
      return { ok: false, error: `Vaativuustaso '${profile.vaativuustasoId}' not found in TES '${tes.id}'` };
    }
  } else if (profile.jobTitleId) {
    vt = tes.vaativuustasot.find((v) => v.jobTitles.some((j) => j.id === profile.jobTitleId));
    if (!vt) return { ok: false, error: `Job title '${profile.jobTitleId}' not found in TES '${tes.id}'` };
  } else {
    return { ok: false, error: `Profile has neither vaativuustasoId nor jobTitleId for TES '${tes.id}'` };
  }

  const slice = payTableSliceOn(tes, onDate);
  const sliceVt = slice?.vaativuustasot.find((v) => v.id === vt!.id);
  if (sliceVt) vt = sliceVt;

  const years = profile.experienceYears;
  const tier = [...vt.tiers].reverse().find((t) => t.minYears <= years);
  if (!tier) {
    return { ok: false, error: `No pay tier in '${vt.id}' matches ${years} years of experience` };
  }

  const rate = resolveRegionValue(tier.ratesByRegion, profile.region, tes.regions);
  if (rate === undefined) {
    return {
      ok: false,
      error: `No rate for region '${profile.region}' in '${vt.id}' of TES '${tes.id}' (regions: ${tes.regions.join(', ')})`,
    };
  }
  return { ok: true, value: { vaativuustaso: vt, tierMinYears: tier.minYears, rate } };
}

function assertFiniteNonNeg(value: number | undefined, name: string): void {
  if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
    throw new Error(`${name} must be a finite number >= 0 (got ${value})`);
  }
}

export function resolveBaseRate(profile: UserProfile, tes: TesSchema | undefined, onDate?: string): ResolvedBaseRate {
  if (!Number.isFinite(profile.experienceYears) || profile.experienceYears < 0) {
    throw new Error(`experienceYears must be a finite number >= 0 (got ${profile.experienceYears})`);
  }
  const override = profile.manualBaseRateOverride;
  if (override !== undefined && (!Number.isFinite(override) || override <= 0)) {
    throw new Error(`manualBaseRateOverride must be a positive number (got ${override})`);
  }
  assertFiniteNonNeg(profile.personalBonusEur, 'personalBonusEur');
  assertFiniteNonNeg(profile.responsibilityBonusEur, 'responsibilityBonusEur');

  const attempt = resolveFromTes(profile, tes, onDate);
  if (!attempt.ok && override === undefined) {
    throw new Error(`Cannot resolve base rate: ${attempt.error}. Set manualBaseRateOverride to continue.`);
  }

  const resolved = attempt.ok ? attempt.value : undefined;
  const unit = profile.employmentType;
  const divisor = tes?.monthlyToHourlyDivisor ?? DEFAULT_MONTHLY_TO_HOURLY_DIVISOR;
  // The TES table is in the vaativuustaso's unit; convert it to the profile's unit.
  let tesMinimum: number | null = null;
  if (resolved) {
    const tableUnit = resolved.vaativuustaso.unit;
    const raw = dec(resolved.rate);
    tesMinimum = toEur(
      tableUnit === unit ? raw : tableUnit === 'MONTHLY' ? raw.div(divisor) : raw.times(divisor),
    );
  }
  // At this point either override is set or resolved exists. The override is in the profile's unit.
  const base = override ?? (tesMinimum as number);

  const effective = dec(base)
    .plus(profile.personalBonusEur ?? 0)
    .plus(profile.responsibilityBonusEur ?? 0);
  const effectiveRate = toEur(effective);

  const hourlyRate = unit === 'HOURLY' ? effectiveRate : toEur(effective.div(divisor));

  const result: ResolvedBaseRate = {
    unit,
    tesMinimum,
    effectiveRate,
    hourlyRate,
    source: override !== undefined ? 'OVERRIDE' : 'TES',
  };
  if (resolved) {
    result.vaativuustasoId = resolved.vaativuustaso.id;
    result.tierMinYears = resolved.tierMinYears;
  }
  return result;
}

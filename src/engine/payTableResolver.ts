/**
 * Resolves a user's base pay rate from a TES pay table (palkkataulukko),
 * a manual override, and personal modifiers.
 *
 * Rules:
 * - Vaativuustaso: `profile.vaativuustasoId` if set, otherwise the one whose
 *   job titles contain `profile.jobTitleId`.
 * - Tier: the highest tier with `minYears <= profile.experienceYears`.
 * - Region: `profile.region`; if the TES has no value for it, the aliases
 *   PKS <-> KL_1 and MUU_SUOMI <-> KL_2 are tried, and finally the TES's only
 *   region if it defines exactly one.
 * - `manualBaseRateOverride` replaces the TES minimum (source 'OVERRIDE');
 *   the TES minimum is still reported when it can be resolved.
 * - effectiveRate = (override ?? tesMinimum) + personalBonusEur + responsibilityBonusEur.
 * - hourlyRate = effectiveRate (HOURLY) or effectiveRate / divisor (MONTHLY),
 *   where divisor = tes.monthlyToHourlyDivisor, or DEFAULT_MONTHLY_TO_HOURLY_DIVISOR
 *   (160 h) when no TES is available (custom profile with a monthly override).
 * - unit: the vaativuustaso's unit when resolved from the TES, else profile.employmentType.
 */
import { dec, toEur } from './money';
import type {
  EmploymentType,
  Region,
  ResolvedBaseRate,
  TesSchema,
  UserProfile,
  VaativuustasoConfig,
} from './types';

/** Fallback divisor (h/month) used for MONTHLY pay when no TES is given. */
export const DEFAULT_MONTHLY_TO_HOURLY_DIVISOR = 160;

const REGION_ALIASES: Record<Region, Region[]> = {
  PKS: ['KL_1'],
  KL_1: ['PKS'],
  MUU_SUOMI: ['KL_2'],
  KL_2: ['MUU_SUOMI'],
};

interface TesResolution {
  vaativuustaso: VaativuustasoConfig;
  tierMinYears: number;
  rate: number;
}

type Attempt = { ok: true; value: TesResolution } | { ok: false; error: string };

function pickRegionRate(rates: Record<string, number>, region: Region, tes: TesSchema): number | undefined {
  if (rates[region] !== undefined) return rates[region];
  for (const alias of REGION_ALIASES[region]) {
    if (rates[alias] !== undefined) return rates[alias];
  }
  if (tes.regions.length === 1) return rates[tes.regions[0]];
  return undefined;
}

function resolveFromTes(profile: UserProfile, tes: TesSchema | undefined): Attempt {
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

  const years = profile.experienceYears;
  const tier = [...vt.tiers].reverse().find((t) => t.minYears <= years);
  if (!tier) {
    return { ok: false, error: `No pay tier in '${vt.id}' matches ${years} years of experience` };
  }

  const rate = pickRegionRate(tier.ratesByRegion, profile.region, tes);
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

export function resolveBaseRate(profile: UserProfile, tes: TesSchema | undefined): ResolvedBaseRate {
  if (!Number.isFinite(profile.experienceYears) || profile.experienceYears < 0) {
    throw new Error(`experienceYears must be a finite number >= 0 (got ${profile.experienceYears})`);
  }
  const override = profile.manualBaseRateOverride;
  if (override !== undefined && (!Number.isFinite(override) || override <= 0)) {
    throw new Error(`manualBaseRateOverride must be a positive number (got ${override})`);
  }
  assertFiniteNonNeg(profile.personalBonusEur, 'personalBonusEur');
  assertFiniteNonNeg(profile.responsibilityBonusEur, 'responsibilityBonusEur');

  const attempt = resolveFromTes(profile, tes);
  if (!attempt.ok && override === undefined) {
    throw new Error(`Cannot resolve base rate: ${attempt.error}. Set manualBaseRateOverride to continue.`);
  }

  const resolved = attempt.ok ? attempt.value : undefined;
  const unit: EmploymentType = resolved ? resolved.vaativuustaso.unit : profile.employmentType;
  const tesMinimum = resolved ? toEur(resolved.rate) : null;
  // At this point either override is set or resolved exists.
  const base = override ?? (tesMinimum as number);

  const effective = dec(base)
    .plus(profile.personalBonusEur ?? 0)
    .plus(profile.responsibilityBonusEur ?? 0);
  const effectiveRate = toEur(effective);

  const divisor = tes?.monthlyToHourlyDivisor ?? DEFAULT_MONTHLY_TO_HOURLY_DIVISOR;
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

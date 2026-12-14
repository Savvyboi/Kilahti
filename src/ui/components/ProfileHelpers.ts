/**
 * Pure helpers for the profile strip and profile sheet: percent <-> fraction
 * conversion, the sheet's editable draft and its validation, and summary data
 * for the profile chip. No React.
 */
import { isValidIsoDate } from '../../engine/isoDate';
import { findJobTitle } from '../../engine/tes/registry';
import { resolveBaseRate } from '../../engine/payTableResolver';
import type {
  AgeGroup,
  EmploymentType,
  FringeBenefit,
  FringeBenefitKind,
  Region,
  ResolvedBaseRate,
  TesSchema,
  UserProfile,
  WorkingTimeModel,
} from '../../engine/types';
import type { UiLocale } from '../../store/useAppStore';
import { fmtMoney, parseDecimal } from '../lib/format';
import { MAX_PAYDAY_OFFSET_DAYS, type PayPeriodConfig } from '../lib/periods';
import { DEFAULT_TES_ID } from '../model/actions';

export const MAX_EXPERIENCE_YEARS = 50;

export type FieldError = 'invalid' | 'range' | 'required';

/** Result of parsing one text input: empty, a valid number, or an error. */
export type ParsedField = { ok: true; value: number | null } | { ok: false; error: FieldError };


function round(n: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(n * f + (n >= 0 ? 1e-9 : -1e-9)) / f;
}

/** Format a number for an input field: up to `max` decimals, comma in Finnish, no grouping. */
export function numberToInput(n: number | undefined | null, locale: UiLocale, max = 2): string {
  if (n === undefined || n === null || !Number.isFinite(n)) return '';
  const s = String(round(n, max));
  return locale === 'en' ? s : s.replace('.', ',');
}

/** Fraction (0.185) to percent input text ("18,5"). Undefined gives ''. */
export function fractionToPercentInput(fraction: number | undefined, locale: UiLocale): string {
  if (fraction === undefined) return '';
  return numberToInput(fraction * 100, locale, 2);
}

/**
 * Parse a user-typed number. Empty input gives `{ ok: true, value: null }`.
 * `min`/`max` are inclusive unless `minExclusive` is set.
 */
export function parseNumberInput(
  input: string,
  opts: { min?: number; max?: number; minExclusive?: boolean } = {},
): ParsedField {
  if (input.trim() === '') return { ok: true, value: null };
  const n = parseDecimal(input);
  if (n === null) return { ok: false, error: 'invalid' };
  if (opts.min !== undefined && (opts.minExclusive ? n <= opts.min : n < opts.min)) return { ok: false, error: 'range' };
  if (opts.max !== undefined && n > opts.max) return { ok: false, error: 'range' };
  return { ok: true, value: n };
}

/** Parse a percent input ("18,5" or "18.5 %") to a fraction (0.185), range 0..100. */
export function parsePercentInput(input: string): ParsedField {
  const r = parseNumberInput(input, { min: 0, max: 100 });
  if (!r.ok || r.value === null) return r;
  return { ok: true, value: round(r.value / 100, 6) };
}

/** Parse a money input (EUR, >= 0, rounded to cents). */
export function parseMoneyInput(input: string, opts: { positive?: boolean } = {}): ParsedField {
  const r = parseNumberInput(input, { min: 0, minExclusive: opts.positive });
  if (!r.ok || r.value === null) return r;
  return { ok: true, value: round(r.value, 2) };
}

export function clampYears(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(MAX_EXPERIENCE_YEARS, Math.max(0, Math.round(n)));
}

/** resolveBaseRate that returns null instead of throwing. */
export function safeResolveBaseRate(profile: UserProfile, tes: TesSchema | undefined): ResolvedBaseRate | null {
  try {
    return resolveBaseRate(profile, tes);
  } catch {
    return null;
  }
}

export function tesName(tes: TesSchema, locale: UiLocale): string {
  return tes.name[locale] || tes.name.fi;
}

export interface ProfileSummary {
  tesName: string | null;
  jobTitle: string | null;
  level: string | null;
  rate: ResolvedBaseRate | null;
}

/** Data for the profile chip: TES name, job title, level and resolved rate (in the UI language). */
export function summarizeProfile(profile: UserProfile, tes: TesSchema | undefined, locale: UiLocale): ProfileSummary {
  const rate = safeResolveBaseRate(profile, tes);
  if (!tes) return { tesName: null, jobTitle: null, level: null, rate };
  const match = profile.jobTitleId ? findJobTitle(tes, profile.jobTitleId) : undefined;
  const levelId = rate?.vaativuustasoId ?? profile.vaativuustasoId ?? match?.vaativuustaso.id;
  const vt = tes.vaativuustasot.find((v) => v.id === levelId);
  return {
    tesName: tesName(tes, locale),
    jobTitle: match ? match.jobTitle[locale] || match.jobTitle.fi : null,
    level: vt ? vt.label[locale] || vt.label.fi : null,
    rate,
  };
}

/**
 * True for a profile nobody has edited yet: exactly what `defaultProfile()`
 * creates. Used to show the first-run intro in the sheet.
 */
export function isPristineProfile(profile: UserProfile): boolean {
  const keys = Object.keys(profile).filter((k) => (profile as unknown as Record<string, unknown>)[k] !== undefined);
  const expected = ['id', 'tesId', 'jobTitleId', 'experienceYears', 'region', 'employmentType', 'workingTimeModel', 'ageGroup'];
  return (
    keys.length === expected.length &&
    expected.every((k) => keys.includes(k)) &&
    profile.tesId === DEFAULT_TES_ID &&
    profile.jobTitleId === 'myyja' &&
    profile.experienceYears === 0 &&
    profile.region === 'MUU_SUOMI' &&
    profile.employmentType === 'HOURLY' &&
    profile.workingTimeModel === 'GENERAL' &&
    profile.ageGroup === '18_TO_64'
  );
}

// ---------------------------------------------------------------------------
// Sheet draft
// ---------------------------------------------------------------------------

export type UnionMode = 'NONE' | 'RATE' | 'FIXED';

export interface ProfileDraft {
  tesId: string;
  jobTitleId?: string;
  vaativuustasoId?: string;
  experienceYears: number;
  region: Region;
  employmentType: EmploymentType;
  workingTimeModel: WorkingTimeModel;
  ageGroup: AgeGroup;
  birthDate: string;
  kta: string;
  paydayOffset: string;
  /** Fringe benefits: kind and monthly taxable value as typed. */
  benefits: Array<{ kind: FringeBenefitKind; value: string }>;
  personalBonus: string;
  responsibilityBonus: string;
  override: string;
  employmentStartDate: string;
  jaksoStartDate: string;
  taxOn: boolean;
  taxBase: string;
  taxAdditional: string;
  taxLimit: string;
  unionMode: UnionMode;
  unionRate: string;
  unionFixed: string;
  periodKind: PayPeriodConfig['kind'];
  periodAnchor: string;
}

export type DraftField =
  | 'personalBonus'
  | 'responsibilityBonus'
  | 'override'
  | 'employmentStartDate'
  | 'jaksoStartDate'
  | 'birthDate'
  | 'kta'
  | 'paydayOffset'
  | 'benefits'
  | 'taxBase'
  | 'taxAdditional'
  | 'taxLimit'
  | 'unionRate'
  | 'unionFixed'
  | 'periodAnchor';

export type DraftErrors = Partial<Record<DraftField, FieldError>>;

export function profileToDraft(profile: UserProfile, period: PayPeriodConfig, locale: UiLocale): ProfileDraft {
  const unionMode: UnionMode =
    profile.unionFeeFixedEur !== undefined ? 'FIXED' : profile.unionFeeRate !== undefined ? 'RATE' : 'NONE';
  return {
    tesId: profile.tesId,
    jobTitleId: profile.jobTitleId,
    vaativuustasoId: profile.vaativuustasoId,
    experienceYears: profile.experienceYears,
    region: profile.region,
    employmentType: profile.employmentType,
    workingTimeModel: profile.workingTimeModel,
    ageGroup: profile.ageGroup,
    birthDate: profile.birthDate ?? '',
    kta: numberToInput(profile.ktaHourlyRate, locale),
    paydayOffset: period.paydayOffsetDays ? String(period.paydayOffsetDays) : '',
    benefits: (profile.fringeBenefits ?? []).map((b) => ({ kind: b.kind, value: numberToInput(b.monthlyValue, locale) })),
    personalBonus: numberToInput(profile.personalBonusEur, locale),
    responsibilityBonus: numberToInput(profile.responsibilityBonusEur, locale),
    override: numberToInput(profile.manualBaseRateOverride, locale),
    employmentStartDate: profile.employmentStartDate ?? '',
    jaksoStartDate: profile.jaksoStartDate ?? '',
    taxOn: profile.taxCard !== undefined,
    taxBase: fractionToPercentInput(profile.taxCard?.baseRate, locale),
    taxAdditional: fractionToPercentInput(profile.taxCard?.additionalRate, locale),
    taxLimit: numberToInput(profile.taxCard?.annualIncomeLimit, locale),
    unionMode,
    unionRate: fractionToPercentInput(profile.unionFeeRate, locale),
    unionFixed: numberToInput(profile.unionFeeFixedEur, locale),
    periodKind: period.kind,
    periodAnchor: period.kind === 'TWO_WEEKS' ? period.anchor : '',
  };
}

/** Switch the draft to another TES: picks its first job title and a valid region / unit. */
export function draftWithTes(draft: ProfileDraft, tes: TesSchema): ProfileDraft {
  const firstVt = tes.vaativuustasot[0];
  const keepJob = draft.jobTitleId ? findJobTitle(tes, draft.jobTitleId) : undefined;
  const vt = keepJob?.vaativuustaso ?? firstVt;
  return {
    ...draft,
    tesId: tes.id,
    jobTitleId: keepJob ? draft.jobTitleId : vt?.jobTitles[0]?.id,
    vaativuustasoId: keepJob || vt?.jobTitles.length ? undefined : vt?.id,
    region: tes.regions.includes(draft.region) ? draft.region : (tes.regions[0] ?? draft.region),
    employmentType: vt?.unit ?? draft.employmentType,
    // Jaksotyö agreements start in their period model; others in general working time.
    workingTimeModel: tes.defaultWorkingTimeModel ?? 'GENERAL',
  };
}

/** Pick a job title; the level follows from it. */
export function draftWithJobTitle(draft: ProfileDraft, tes: TesSchema, jobTitleId: string): ProfileDraft {
  const m = findJobTitle(tes, jobTitleId);
  if (!m) return draft;
  return { ...draft, jobTitleId, vaativuustasoId: undefined, employmentType: m.vaativuustaso.unit };
}

/** Pick a level directly; keeps the job title only if it belongs to that level. */
export function draftWithLevel(draft: ProfileDraft, tes: TesSchema, vaativuustasoId: string): ProfileDraft {
  const vt = tes.vaativuustasot.find((v) => v.id === vaativuustasoId);
  if (!vt) return draft;
  const keepJob = draft.jobTitleId !== undefined && vt.jobTitles.some((j) => j.id === draft.jobTitleId);
  return {
    ...draft,
    vaativuustasoId,
    jobTitleId: keepJob ? draft.jobTitleId : undefined,
    employmentType: vt.unit,
  };
}

export interface DraftResult {
  errors: DraftErrors;
  /** Patch for updateProfile (undefined values clear a key). Fields with errors are left as undefined. */
  patch: Partial<UserProfile>;
  /** Null when the anchor date is invalid. */
  period: PayPeriodConfig | null;
}

/** Validate the draft and turn it into a profile patch + pay period config. */
export function evaluateDraft(draft: ProfileDraft): DraftResult {
  const errors: DraftErrors = {};
  const take = (field: DraftField, r: ParsedField): number | undefined => {
    if (!r.ok) {
      errors[field] = r.error;
      return undefined;
    }
    return r.value ?? undefined;
  };

  const personalBonusEur = take('personalBonus', parseMoneyInput(draft.personalBonus));
  const responsibilityBonusEur = take('responsibilityBonus', parseMoneyInput(draft.responsibilityBonus));
  const manualBaseRateOverride = take('override', parseMoneyInput(draft.override, { positive: true }));
  const ktaHourlyRate = take('kta', parseMoneyInput(draft.kta, { positive: true }));

  let birthDate: string | undefined;
  const bd = draft.birthDate.trim();
  if (bd !== '') {
    if (isValidIsoDate(bd) && bd >= '1900-01-01') birthDate = bd;
    else errors.birthDate = 'invalid';
  }

  const fringeBenefits: FringeBenefit[] = [];
  for (const b of draft.benefits) {
    const r = parseMoneyInput(b.value);
    if (!r.ok) errors.benefits = r.error;
    else if (r.value !== null && r.value > 0) fringeBenefits.push({ kind: b.kind, monthlyValue: r.value });
  }

  let paydayOffsetDays: number | undefined;
  const po = draft.paydayOffset.trim();
  if (po !== '') {
    if (!/^\d{1,3}$/.test(po)) errors.paydayOffset = 'invalid';
    else if (Number(po) > MAX_PAYDAY_OFFSET_DAYS) errors.paydayOffset = 'range';
    else if (Number(po) > 0) paydayOffsetDays = Number(po);
  }

  let employmentStartDate: string | undefined;
  const sd = draft.employmentStartDate.trim();
  if (sd !== '') {
    if (isValidIsoDate(sd)) employmentStartDate = sd;
    else errors.employmentStartDate = 'invalid';
  }

  // Only kept for jaksotyö; left empty it follows the two-week pay period.
  let jaksoStartDate: string | undefined;
  const jd = draft.jaksoStartDate.trim();
  if (draft.workingTimeModel !== 'GENERAL' && jd !== '') {
    if (isValidIsoDate(jd)) jaksoStartDate = jd;
    else errors.jaksoStartDate = 'invalid';
  }

  let taxCard: UserProfile['taxCard'];
  if (draft.taxOn) {
    const baseRate = take('taxBase', parsePercentInput(draft.taxBase));
    const additionalRate = take('taxAdditional', parsePercentInput(draft.taxAdditional));
    const annualIncomeLimit = take('taxLimit', parseMoneyInput(draft.taxLimit));
    if (baseRate === undefined && !errors.taxBase) errors.taxBase = 'required';
    if (baseRate !== undefined) {
      taxCard = { baseRate };
      if (additionalRate !== undefined) taxCard.additionalRate = additionalRate;
      if (annualIncomeLimit !== undefined) taxCard.annualIncomeLimit = annualIncomeLimit;
    }
  }

  let unionFeeRate: number | undefined;
  let unionFeeFixedEur: number | undefined;
  if (draft.unionMode === 'RATE') {
    unionFeeRate = take('unionRate', parsePercentInput(draft.unionRate));
    if (unionFeeRate === undefined && !errors.unionRate) errors.unionRate = 'required';
  } else if (draft.unionMode === 'FIXED') {
    unionFeeFixedEur = take('unionFixed', parseMoneyInput(draft.unionFixed));
    if (unionFeeFixedEur === undefined && !errors.unionFixed) errors.unionFixed = 'required';
  }

  let period: PayPeriodConfig | null;
  const payday = paydayOffsetDays !== undefined ? { paydayOffsetDays } : {};
  if (draft.periodKind === 'TWO_WEEKS') {
    if (isValidIsoDate(draft.periodAnchor)) period = { kind: 'TWO_WEEKS', anchor: draft.periodAnchor, ...payday };
    else {
      errors.periodAnchor = draft.periodAnchor.trim() === '' ? 'required' : 'invalid';
      period = null;
    }
  } else period = { kind: draft.periodKind, ...payday };

  const patch: Partial<UserProfile> = {
    tesId: draft.tesId,
    jobTitleId: draft.jobTitleId,
    vaativuustasoId: draft.vaativuustasoId,
    experienceYears: clampYears(draft.experienceYears),
    region: draft.region,
    employmentType: draft.employmentType,
    workingTimeModel: draft.workingTimeModel,
    ageGroup: draft.ageGroup,
    birthDate,
    ktaHourlyRate,
    fringeBenefits: fringeBenefits.length > 0 ? fringeBenefits : undefined,
    personalBonusEur,
    responsibilityBonusEur,
    manualBaseRateOverride,
    employmentStartDate,
    jaksoStartDate,
    taxCard,
    unionFeeRate,
    unionFeeFixedEur,
  };
  return { errors, patch, period };
}

export function hasErrors(errors: DraftErrors): boolean {
  return Object.keys(errors).length > 0;
}

/** Apply a patch like updateProfile does (undefined clears a key), without saving. */
export function applyPatch(profile: UserProfile, patch: Partial<UserProfile>): UserProfile {
  const next: UserProfile = { ...profile, ...patch };
  for (const k of Object.keys(next) as Array<keyof UserProfile>) if (next[k] === undefined) delete next[k];
  return next;
}

export interface DraftPreview extends DraftResult {
  profile: UserProfile;
  rate: ResolvedBaseRate | null;
}

/**
 * Evaluate the draft against the saved profile and its TES. Adds an
 * `override: 'required'` error when no base rate can be resolved without one.
 */
export function previewDraft(base: UserProfile, draft: ProfileDraft, tes: TesSchema | undefined): DraftPreview {
  const res = evaluateDraft(draft);
  const profile = applyPatch(base, res.patch);
  const rate = safeResolveBaseRate(profile, tes);
  if (!rate && !res.errors.override) res.errors.override = 'required';
  return { ...res, profile, rate };
}

/** i18n key of a region's short label (PKS / Muu Suomi). */
export function regionLabelKey(r: Region): string {
  return `ui.profile.regionShort.${r}`;
}

/** "13,45 €/h"-style rate text parts: amount and whether the unit is monthly. */
export function rateAmountText(rate: ResolvedBaseRate, locale: UiLocale): string {
  return fmtMoney(rate.effectiveRate, locale);
}

/** Short union fee text for summaries: "1,3 %", "12,00 €" or null when none. */
export function unionSummary(profile: UserProfile, locale: UiLocale): string | null {
  if (profile.unionFeeRate !== undefined) return `${fractionToPercentInput(profile.unionFeeRate, locale)} %`;
  if (profile.unionFeeFixedEur !== undefined) return `${fmtMoney(profile.unionFeeFixedEur, locale)} €`;
  return null;
}

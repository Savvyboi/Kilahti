import { describe, it, expect } from 'vitest';
import { resolveBaseRate, DEFAULT_MONTHLY_TO_HOURLY_DIVISOR } from '../../engine/payTableResolver';
import { getTes } from '../../engine/tes/registry';
import { parseTes } from '../../engine/tes/schema';
import soteLegacy from '../fixtures/sote-legacy.json';
import type { TesSchema, UserProfile } from '../../engine/types';

const kaupan = getTes('kaupan-tes-2026')!;
// Engine fixture with the pre-2026-10 SOTE figures (2830.32 €/month nurse).
const sote = parseTes(soteLegacy);
const mara = getTes('mara-tes-2026')!;
const vartiointi = getTes('vartiointi-tes-2026')!;

function profile(p: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'u1',
    tesId: 'kaupan-tes-2026',
    experienceYears: 0,
    region: 'PKS',
    employmentType: 'HOURLY',
    workingTimeModel: 'GENERAL',
    ageGroup: '18_TO_64',
    ...p,
  };
}

function customTes(overrides: Partial<TesSchema> = {}): TesSchema {
  return {
    id: 'mini',
    name: { fi: 'Mini', en: 'Mini' },
    union: 'X',
    validFrom: '2026-01-01',
    validTo: '2026-12-31',
    standardWeeklyHours: 40,
    monthlyToHourlyDivisor: 150,
    sundayMultiplier: 1,
    regions: ['KL_1', 'KL_2'],
    vaativuustasot: [
      {
        id: 'M1',
        label: { fi: 'M1', en: 'M1' },
        unit: 'MONTHLY',
        jobTitles: [{ id: 'job', fi: 'Työ', en: 'Job' }],
        tiers: [{ minYears: 0, ratesByRegion: { KL_1: 3000, KL_2: 2900 } }],
      },
    ],
    bonusRules: [],
    overtime: {
      dailyThresholdHours: 8,
      dailyFirstTierHours: 2,
      dailyFirstTierMultiplier: 0.5,
      dailySecondTierMultiplier: 1,
      weeklyThresholdHours: 40,
      weeklyMultiplier: 0.5,
    },
    ...overrides,
  };
}

describe('resolveBaseRate – TES lookup', () => {
  it('resolves Kaupan B (myyja) by job title, PKS, first tier', () => {
    const r = resolveBaseRate(profile({ jobTitleId: 'myyja' }), kaupan);
    expect(r).toEqual({
      unit: 'HOURLY',
      tesMinimum: 13.66,
      effectiveRate: 13.66,
      hourlyRate: 13.66,
      source: 'TES',
      vaativuustasoId: 'B',
      tierMinYears: 0,
    });
  });

  it('uses the MUU_SUOMI region', () => {
    const r = resolveBaseRate(profile({ jobTitleId: 'myyja', region: 'MUU_SUOMI' }), kaupan);
    expect(r.tesMinimum).toBe(13.13);
  });

  it.each([
    [0, 0, 13.66],
    [2.99, 0, 13.66],
    [3, 3, 14.17],
    [4, 3, 14.17],
    [5, 5, 14.97],
    [8, 8, 15.64],
    [30, 8, 15.64],
  ])('experience %s years -> tier %s (%s €/h)', (years, tier, rate) => {
    const r = resolveBaseRate(profile({ jobTitleId: 'myyja', experienceYears: years }), kaupan);
    expect(r.tierMinYears).toBe(tier);
    expect(r.tesMinimum).toBe(rate);
  });

  it('vaativuustasoId takes precedence over jobTitleId', () => {
    const r = resolveBaseRate(profile({ jobTitleId: 'myyja', vaativuustasoId: 'D' }), kaupan);
    expect(r.vaativuustasoId).toBe('D');
    expect(r.tesMinimum).toBe(15.36);
  });

  it('resolves MaRa experience steps and Vartiointi regions', () => {
    expect(resolveBaseRate(profile({ jobTitleId: 'kokki', experienceYears: 6 }), mara).tesMinimum).toBe(14.51);
    expect(
      resolveBaseRate(profile({ vaativuustasoId: 'IV', experienceYears: 7, region: 'MUU_SUOMI' }), vartiointi)
        .tesMinimum,
    ).toBe(14.86);
  });

  it('falls back PKS <-> KL_1 and MUU_SUOMI <-> KL_2', () => {
    const tes = customTes();
    const monthly = { employmentType: 'MONTHLY' } as const;
    expect(resolveBaseRate(profile({ ...monthly, jobTitleId: 'job', region: 'PKS' }), tes).tesMinimum).toBe(3000);
    expect(resolveBaseRate(profile({ ...monthly, jobTitleId: 'job', region: 'MUU_SUOMI' }), tes).tesMinimum).toBe(2900);
    expect(resolveBaseRate(profile({ jobTitleId: 'myyja', region: 'KL_1' }), kaupan).tesMinimum).toBe(13.66);
    expect(resolveBaseRate(profile({ jobTitleId: 'myyja', region: 'KL_2' }), kaupan).tesMinimum).toBe(13.13);
  });

  it('falls back to the only region of a single-region TES', () => {
    const tes = customTes({ regions: ['KL_1'] });
    tes.vaativuustasot[0].tiers[0].ratesByRegion = { KL_1: 3000 };
    expect(resolveBaseRate(profile({ employmentType: 'MONTHLY', jobTitleId: 'job', region: 'KL_2' }), tes).tesMinimum).toBe(3000);
  });
});

describe('resolveBaseRate – monthly pay', () => {
  it('SOTE sairaanhoitaja, monthly: hourly = monthly / 163', () => {
    const r = resolveBaseRate(profile({ tesId: 'sote-tes-2026', jobTitleId: 'sairaanhoitaja', employmentType: 'MONTHLY' }), sote);
    expect(r.unit).toBe('MONTHLY');
    expect(r.tesMinimum).toBe(2830.32);
    expect(r.effectiveRate).toBe(2830.32);
    expect(r.hourlyRate).toBe(17.36); // 2830.32 / 163 = 17.3639...
  });

  it('follows the profile employment type: a monthly table read as hourly is divided by the divisor', () => {
    const r = resolveBaseRate(profile({ tesId: 'sote-tes-2026', jobTitleId: 'sairaanhoitaja', employmentType: 'HOURLY' }), sote);
    expect(r.unit).toBe('HOURLY');
    expect(r.tesMinimum).toBe(17.36);
    expect(r.hourlyRate).toBe(17.36);
  });

  it('an hourly table read as monthly is multiplied by the divisor', () => {
    const r = resolveBaseRate(profile({ jobTitleId: 'myyja', employmentType: 'MONTHLY' }), kaupan);
    expect(r.unit).toBe('MONTHLY');
    expect(r.tesMinimum).toBe(2185.6); // 13.66 * 160
    expect(r.hourlyRate).toBe(13.66);
  });

  it('reads an override in the profile unit, whatever the TES table unit', () => {
    // A monthly salary typed on an hourly TES is not taken as EUR/h.
    const monthly = resolveBaseRate(profile({ jobTitleId: 'myyja', employmentType: 'MONTHLY', manualBaseRateOverride: 2400 }), kaupan);
    expect(monthly).toMatchObject({ unit: 'MONTHLY', effectiveRate: 2400, hourlyRate: 15 });
    // An hourly rate typed on a monthly TES is not taken as EUR/month.
    const hourly = resolveBaseRate(profile({ jobTitleId: 'sairaanhoitaja', employmentType: 'HOURLY', manualBaseRateOverride: 15 }), sote);
    expect(hourly).toMatchObject({ unit: 'HOURLY', effectiveRate: 15, hourlyRate: 15 });
  });

  it('SOTE experience step 5 years', () => {
    const r = resolveBaseRate(
      profile({ jobTitleId: 'lahihoitaja', experienceYears: 5, employmentType: 'MONTHLY' }),
      sote,
    );
    expect(r.tesMinimum).toBe(2586.6);
    expect(r.tierMinYears).toBe(5);
  });

  it('uses the TES divisor for monthly overrides', () => {
    const r = resolveBaseRate(profile({ jobTitleId: 'job', employmentType: 'MONTHLY', manualBaseRateOverride: 3000 }), customTes());
    expect(r.hourlyRate).toBe(20);
  });

  it('uses the default divisor 160 for a monthly override without TES', () => {
    expect(DEFAULT_MONTHLY_TO_HOURLY_DIVISOR).toBe(160);
    const r = resolveBaseRate(
      profile({ tesId: 'custom', employmentType: 'MONTHLY', manualBaseRateOverride: 2500 }),
      undefined,
    );
    expect(r).toEqual({
      unit: 'MONTHLY',
      tesMinimum: null,
      effectiveRate: 2500,
      hourlyRate: 15.63, // 15.625 rounded half-up
      source: 'OVERRIDE',
    });
  });
});

describe('resolveBaseRate – overrides and personal modifiers', () => {
  it('override replaces the TES minimum but still reports it', () => {
    const r = resolveBaseRate(profile({ jobTitleId: 'myyja', manualBaseRateOverride: 15 }), kaupan);
    expect(r).toMatchObject({ source: 'OVERRIDE', tesMinimum: 13.66, effectiveRate: 15, hourlyRate: 15, vaativuustasoId: 'B' });
  });

  it('override works when the TES lookup fails', () => {
    const r = resolveBaseRate(profile({ jobTitleId: 'unknown', manualBaseRateOverride: 14.5 }), kaupan);
    expect(r).toEqual({ unit: 'HOURLY', tesMinimum: null, effectiveRate: 14.5, hourlyRate: 14.5, source: 'OVERRIDE' });
  });

  it('adds personal and responsibility bonuses without float drift', () => {
    const r = resolveBaseRate(
      profile({ jobTitleId: 'myyja', personalBonusEur: 0.1, responsibilityBonusEur: 0.2 }),
      kaupan,
    );
    expect(r.tesMinimum).toBe(13.66);
    expect(r.effectiveRate).toBe(13.96);
    expect(r.hourlyRate).toBe(13.96);
  });

  it('adds bonuses on top of an override, monthly', () => {
    const r = resolveBaseRate(
      profile({ jobTitleId: 'sairaanhoitaja', employmentType: 'MONTHLY', manualBaseRateOverride: 3000, personalBonusEur: 150, responsibilityBonusEur: 110 }),
      sote,
    );
    expect(r.effectiveRate).toBe(3260);
    expect(r.hourlyRate).toBe(20); // 3260 / 163
  });
});

describe('resolveBaseRate – errors', () => {
  it('throws without TES and override', () => {
    expect(() => resolveBaseRate(profile({ tesId: 'custom' }), undefined)).toThrow(
      /Cannot resolve base rate: No TES definition available for 'custom'/,
    );
  });

  it('throws for unknown job title or vaativuustaso', () => {
    expect(() => resolveBaseRate(profile({ jobTitleId: 'astronaut' }), kaupan)).toThrow(/Job title 'astronaut' not found/);
    expect(() => resolveBaseRate(profile({ vaativuustasoId: 'Z' }), kaupan)).toThrow(/Vaativuustaso 'Z' not found/);
  });

  it('throws when neither job title nor vaativuustaso is given', () => {
    expect(() => resolveBaseRate(profile(), kaupan)).toThrow(/neither vaativuustasoId nor jobTitleId/);
  });

  it('throws when the region has no rate and no fallback applies', () => {
    const tes = customTes({ regions: ['KL_1', 'PKS'] });
    tes.vaativuustasot[0].tiers[0].ratesByRegion = { KL_1: 3000, PKS: 3000 };
    expect(() => resolveBaseRate(profile({ jobTitleId: 'job', region: 'MUU_SUOMI' }), tes)).toThrow(
      /No rate for region 'MUU_SUOMI'/,
    );
  });

  it('throws when no tier matches (malformed, unvalidated TES)', () => {
    const tes = customTes();
    tes.vaativuustasot[0].tiers = [{ minYears: 2, ratesByRegion: { KL_1: 1, KL_2: 1 } }];
    expect(() => resolveBaseRate(profile({ jobTitleId: 'job', experienceYears: 1 }), tes)).toThrow(
      /No pay tier in 'M1' matches 1 years/,
    );
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects experienceYears %s', (years) => {
    expect(() => resolveBaseRate(profile({ jobTitleId: 'myyja', experienceYears: years }), kaupan)).toThrow(
      /experienceYears must be/,
    );
  });

  it.each([0, -10, Number.NaN])('rejects manualBaseRateOverride %s', (v) => {
    expect(() => resolveBaseRate(profile({ jobTitleId: 'myyja', manualBaseRateOverride: v }), kaupan)).toThrow(
      /manualBaseRateOverride must be a positive number/,
    );
  });

  it('rejects negative or non-finite bonuses', () => {
    expect(() => resolveBaseRate(profile({ jobTitleId: 'myyja', personalBonusEur: -1 }), kaupan)).toThrow(
      /personalBonusEur/,
    );
    expect(() =>
      resolveBaseRate(profile({ jobTitleId: 'myyja', responsibilityBonusEur: Number.NaN }), kaupan),
    ).toThrow(/responsibilityBonusEur/);
  });
});

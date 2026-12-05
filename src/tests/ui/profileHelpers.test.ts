import { describe, expect, it } from 'vitest';
import { getTes, listTes } from '../../engine/tes/registry';
import type { UserProfile } from '../../engine/types';
import {
  applyPatch,
  clampYears,
  draftWithJobTitle,
  draftWithLevel,
  draftWithTes,
  evaluateDraft,
  fractionToPercentInput,
  hasErrors,
  isPristineProfile,
  numberToInput,
  parseMoneyInput,
  parseNumberInput,
  parsePercentInput,
  previewDraft,
  profileToDraft,
  summarizeProfile,
  unionSummary,
} from '../../ui/components/ProfileHelpers';
import { defaultProfile } from '../../ui/model/actions';

const tes = getTes('kaupan-tes-2026')!;

function base(): UserProfile {
  return { ...defaultProfile(), id: 'p1' };
}

describe('percent and number inputs', () => {
  it('formats fractions as percent text', () => {
    expect(fractionToPercentInput(0.185, 'fi')).toBe('18,5');
    expect(fractionToPercentInput(0.185, 'en')).toBe('18.5');
    expect(fractionToPercentInput(0.1825, 'fi')).toBe('18,25');
    expect(fractionToPercentInput(undefined, 'fi')).toBe('');
    expect(numberToInput(12, 'fi')).toBe('12');
    expect(numberToInput(null, 'fi')).toBe('');
  });

  it('parses percents with comma or dot to fractions', () => {
    expect(parsePercentInput('18,5')).toEqual({ ok: true, value: 0.185 });
    expect(parsePercentInput('1.3 %')).toEqual({ ok: true, value: 0.013 });
    expect(parsePercentInput('  ')).toEqual({ ok: true, value: null });
    expect(parsePercentInput('abc')).toEqual({ ok: false, error: 'invalid' });
    expect(parsePercentInput('120')).toEqual({ ok: false, error: 'range' });
    expect(parsePercentInput('-1')).toEqual({ ok: false, error: 'range' });
  });

  it('parses money and ranges', () => {
    expect(parseMoneyInput('1 234,567')).toEqual({ ok: true, value: 1234.57 });
    expect(parseMoneyInput('0', { positive: true })).toEqual({ ok: false, error: 'range' });
    expect(parseNumberInput('5', { max: 4 })).toEqual({ ok: false, error: 'range' });
  });

  it('clamps years to 0..50', () => {
    expect(clampYears(-1)).toBe(0);
    expect(clampYears(51)).toBe(50);
    expect(clampYears(3.4)).toBe(3);
    expect(clampYears(Number.NaN)).toBe(0);
  });
});

describe('profile summary', () => {
  it('names TES, job, level and rate in the UI language', () => {
    const s = summarizeProfile(base(), tes, 'en');
    expect(s.tesName).toBe(tes.name.en);
    expect(s.jobTitle).toBeTruthy();
    expect(s.level).toMatch(/Pay group/);
    expect(s.rate?.source).toBe('TES');
  });

  it('returns a null rate when it cannot be resolved', () => {
    const s = summarizeProfile({ ...base(), jobTitleId: 'nope' }, tes, 'fi');
    expect(s.rate).toBeNull();
    expect(summarizeProfile(base(), undefined, 'fi').tesName).toBeNull();
  });

  it('summarizes the union fee', () => {
    expect(unionSummary({ ...base(), unionFeeRate: 0.013 }, 'fi')).toBe('1,3 %');
    expect(unionSummary({ ...base(), unionFeeFixedEur: 12 }, 'fi')).toBe('12,00 €');
    expect(unionSummary(base(), 'fi')).toBeNull();
  });

  it('detects a pristine default profile', () => {
    expect(isPristineProfile(base())).toBe(true);
    expect(isPristineProfile({ ...base(), experienceYears: 2 })).toBe(false);
    expect(isPristineProfile({ ...base(), taxCard: { baseRate: 0.2 } })).toBe(false);
  });
});

describe('draft', () => {
  const period = { kind: 'TWO_WEEKS', anchor: '2026-01-05' } as const;

  it('round-trips a profile through the draft', () => {
    const p: UserProfile = {
      ...base(),
      taxCard: { baseRate: 0.185, additionalRate: 0.4, annualIncomeLimit: 30000 },
      unionFeeRate: 0.013,
      personalBonusEur: 0.5,
      employmentStartDate: '2025-03-01',
    };
    const d = profileToDraft(p, period, 'fi');
    expect(d.taxBase).toBe('18,5');
    expect(d.unionMode).toBe('RATE');
    const r = evaluateDraft(d);
    expect(r.errors).toEqual({});
    expect(r.period).toEqual(period);
    expect(applyPatch(p, r.patch)).toEqual(p);
  });

  it('clears the tax card when the toggle is off and union fee when none', () => {
    const p: UserProfile = { ...base(), taxCard: { baseRate: 0.2 }, unionFeeFixedEur: 10 };
    const d = { ...profileToDraft(p, period, 'fi'), taxOn: false, unionMode: 'NONE' as const };
    const next = applyPatch(p, evaluateDraft(d).patch);
    expect(next.taxCard).toBeUndefined();
    expect(next.unionFeeFixedEur).toBeUndefined();
    expect('taxCard' in next).toBe(false);
  });

  it('reports invalid and required fields', () => {
    const d = {
      ...profileToDraft(base(), period, 'fi'),
      taxOn: true,
      taxBase: '',
      personalBonus: 'x',
      unionMode: 'RATE' as const,
      unionRate: '',
      employmentStartDate: '1.2.2025',
      periodAnchor: '',
    };
    const r = evaluateDraft(d);
    expect(r.errors).toEqual({
      taxBase: 'required',
      personalBonus: 'invalid',
      unionRate: 'required',
      employmentStartDate: 'invalid',
      periodAnchor: 'required',
    });
    expect(hasErrors(r.errors)).toBe(true);
    expect(r.period).toBeNull();
  });

  it('keeps a jakso start date only for jaksotyö and validates it', () => {
    const p: UserProfile = { ...base(), workingTimeModel: 'PERIOD_3W', jaksoStartDate: '2026-11-02' };
    const d = profileToDraft(p, period, 'fi');
    expect(d.jaksoStartDate).toBe('2026-11-02');
    expect(applyPatch(p, evaluateDraft(d).patch)).toEqual(p);
    // switching to general working time drops it
    const general = applyPatch(p, evaluateDraft({ ...d, workingTimeModel: 'GENERAL' }).patch);
    expect('jaksoStartDate' in general).toBe(false);
    expect(evaluateDraft({ ...d, jaksoStartDate: '2.11.2026' }).errors).toEqual({ jaksoStartDate: 'invalid' });
  });

  it('requires an override when no rate can be resolved', () => {
    const d = { ...profileToDraft(base(), { kind: 'MONTH' }, 'fi'), jobTitleId: undefined };
    expect(previewDraft(base(), d, tes).errors.override).toBe('required');
    const ok = previewDraft(base(), { ...d, override: '15' }, tes);
    expect(ok.errors).toEqual({});
    expect(ok.rate?.source).toBe('OVERRIDE');
  });

  it('switching to a jaksotyö TES selects its period model, and back to general', () => {
    const d = profileToDraft(base(), period, 'fi');
    const mara = listTes().find((x) => x.id === 'mara-tes-2026')!;
    const toMara = draftWithTes(d, mara);
    expect(toMara.workingTimeModel).toBe('PERIOD_3W');
    expect(draftWithTes(toMara, tes).workingTimeModel).toBe('GENERAL');
  });

  it('switches TES, job title and level consistently', () => {
    const d = profileToDraft(base(), period, 'fi');
    const other = listTes().find((x) => x.id !== tes.id && !x.regions.includes('PKS'))!;
    const switched = draftWithTes({ ...d, region: 'PKS' }, other);
    expect(switched.tesId).toBe(other.id);
    expect(other.regions).toContain(switched.region);
    expect(previewDraft(base(), switched, other).rate).not.toBeNull();

    const vtB = tes.vaativuustasot.find((v) => !v.jobTitles.some((j) => j.id === 'myyja'))!;
    const lvl = draftWithLevel(d, tes, vtB.id);
    expect(lvl.vaativuustasoId).toBe(vtB.id);
    expect(lvl.jobTitleId).toBeUndefined();
    const job = draftWithJobTitle(lvl, tes, vtB.jobTitles[0].id);
    expect(job.jobTitleId).toBe(vtB.jobTitles[0].id);
    expect(job.vaativuustasoId).toBeUndefined();
    expect(draftWithJobTitle(d, tes, 'missing')).toBe(d);
  });
});

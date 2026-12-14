import { describe, expect, it } from 'vitest';
import { changeLocale, en, fi, i18n, initI18n, isSupportedLocale, sv } from '../../i18n';

type Json = string | { [key: string]: Json };

function flatten(obj: Json, prefix = ''): Record<string, string> {
  if (typeof obj === 'string') return { [prefix]: obj };
  return Object.entries(obj).reduce<Record<string, string>>(
    (acc, [k, v]) => ({ ...acc, ...flatten(v, prefix ? `${prefix}.${k}` : k) }),
    {},
  );
}

const fiFlat = flatten(fi as Json);
const enFlat = flatten(en as Json);
const svFlat = flatten(sv as Json);

describe('translation resources', () => {
  it('fi, en and sv have identical key sets', () => {
    expect(Object.keys(enFlat).sort()).toEqual(Object.keys(fiFlat).sort());
    expect(Object.keys(svFlat).sort()).toEqual(Object.keys(fiFlat).sort());
  });

  it('has no empty strings', () => {
    for (const [k, v] of [...Object.entries(fiFlat), ...Object.entries(enFlat), ...Object.entries(svFlat)]) {
      expect(v.trim(), k).not.toBe('');
    }
  });

  it('uses the same interpolation variables in both languages', () => {
    const vars = (s: string) => (s.match(/\{\{\s*\w+\s*\}\}/g) ?? []).sort();
    for (const k of Object.keys(fiFlat)) {
      expect(vars(enFlat[k]), k).toEqual(vars(fiFlat[k]));
      expect(vars(svFlat[k]), k).toEqual(vars(fiFlat[k]));
    }
  });

  it('covers the keys the engine and UI rely on', () => {
    const required = [
      'app.name',
      'app.tagline',
      'app.disclaimer',
      ...['WORK_SHIFT', 'SICK_LEAVE', 'ANNUAL_LEAVE', 'PAID_ABSENCE', 'UNPAID_LEAVE'].map((t) => `entryType.${t}`),
      ...['evening', 'night', 'saturday', 'sunday'].map((b) => `bonus.${b}`),
      ...[
        'base',
        'sick',
        'holiday',
        'holidayBonus',
        'paidAbsence',
        'overtime.50',
        'overtime.100',
        'personalBonus',
        'gross',
        'net',
      ].map((p) => `payslip.${p}`),
      ...['withholding', 'tyel', 'unemployment', 'union'].map((d) => `deduction.${d}`),
      ...[
        'newYear',
        'epiphany',
        'goodFriday',
        'easterSaturday',
        'easterSunday',
        'easterMonday',
        'mayDay',
        'ascension',
        'pentecost',
        'midsummerEve',
        'midsummerDay',
        'allSaints',
        'independenceDay',
        'christmasEve',
        'christmasDay',
        'stStephensDay',
        'newYearsEve',
      ].map((h) => `holiday.${h}`),
      ...['OK', 'UNDERPAID', 'OVERPAID', 'MISSING_ON_PAYSLIP', 'NOT_CALCULATED'].map((s) => `verify.status.${s}`),
      'warning.waitingDay',
      'warning.noTesRate',
      'warning.overlappingShifts',
      'profile.tes',
      'profile.jobTitle',
      'profile.vaativuustaso',
      'profile.experienceYears',
      ...['PKS', 'MUU_SUOMI', 'KL_1', 'KL_2'].map((r) => `profile.region.${r}`),
      'profile.employmentType.label',
      'profile.workingTimeModel.label',
      'profile.ageGroup.label',
      'profile.taxCard.baseRate',
      'profile.unionFee.label',
      ...['save', 'cancel', 'delete', 'export', 'import'].map((a) => `common.${a}`),
      ...[1, 2, 3, 4, 5, 6, 7].map((d) => `weekday.${d}`),
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => `month.${m}`),
    ];
    for (const key of required) {
      expect(fiFlat[key], `fi missing ${key}`).toBeTypeOf('string');
    }
  });
});

describe('i18n init', () => {
  it('initialises with Finnish fallback and switches language', async () => {
    await initI18n();
    expect(i18n.language).toBe('fi');
    expect(i18n.t('payslip.overtime.50')).toBe('Ylityö 50 %');
    expect(i18n.t('unit.days', { count: 2 })).toBe('2 päivää');

    await changeLocale('en');
    expect(i18n.t('bonus.evening')).toBe('Evening bonus');
    expect(i18n.t('unit.days', { count: 1 })).toBe('1 day');

    await changeLocale('sv');
    expect(i18n.t('bonus.evening')).toBe('Kvällstillägg');
    expect(i18n.t('unit.days', { count: 2 })).toBe('2 dagar');
    expect(i18n.t('ui.panel.docKind_dossier')).toBe('Utredning');

    await changeLocale('xx');
    expect(i18n.language).toBe('fi');
    expect(isSupportedLocale('en')).toBe(true);
    expect(isSupportedLocale('sv')).toBe(true);
    expect(isSupportedLocale('de')).toBe(false);
  });
});

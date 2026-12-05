/**
 * "Lisätiedot ja vero" strip under the calendar: profile chip, tax rate,
 * union fee, years of service, region and a button to the profile sheet.
 * On phones it collapses to one settings row that opens the sheet.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Region, UserProfile } from '../../engine/types';
import { useAppStore } from '../../store/useAppStore';
import { fmtMoney } from '../lib/format';
import { updateProfile } from '../model/actions';
import { usePaneeli } from '../model/PaneeliContext';
import { CommitInput, RegionControl, YearsStepper } from './ProfileFields';
import {
  fractionToPercentInput,
  parsePercentInput,
  rateAmountText,
  regionLabelKey,
  summarizeProfile,
  unionSummary,
} from './ProfileHelpers';
import './ProfileStrip.css';

export function ProfileStrip() {
  const { t } = useTranslation();
  const { profile, tes } = usePaneeli();
  const locale = useAppStore((s) => s.locale);
  const openProfileSheet = useAppStore((s) => s.openProfileSheet);
  const [saveFailed, setSaveFailed] = useState(false);
  const [taxRev, setTaxRev] = useState(0);

  if (!profile) return null;

  const save = (patch: Partial<UserProfile>) => {
    setSaveFailed(false);
    updateProfile(profile, patch).catch(() => setSaveFailed(true));
  };

  const summary = summarizeProfile(profile, tes, locale);
  const unitText = summary.rate?.unit === 'MONTHLY' ? t('ui.profile.perMonth') : t('ui.profile.perHour');
  const rateText = summary.rate ? `${rateAmountText(summary.rate, locale)} ${unitText}` : t('ui.profile.noRate');
  const sub = [summary.jobTitle, summary.level, rateText].filter(Boolean).join(' · ');
  const title = summary.tesName ?? t('ui.profile.noTesSelected');

  const taxText = fractionToPercentInput(profile.taxCard?.baseRate, locale);
  const unionText = fractionToPercentInput(profile.unionFeeRate, locale);
  const regions: Region[] = tes?.regions.length ? tes.regions : [profile.region];

  const settingsSum = t('ui.profile.settingsSummary', {
    tax: taxText || t('ui.profile.none'),
    union: unionSummary(profile, locale) ?? t('ui.profile.none'),
    years: profile.experienceYears,
    region: t(regionLabelKey(profile.region)),
  });

  return (
    <>
      <section className="strip profile-strip" aria-label={t('ui.profile.stripLabel')}>
        <div className="sitem profile-chipitem">
          <span className="eyebrow">{t('ui.profile.profile')}</span>
          <button
            type="button"
            className="chip profile-chip"
            onClick={openProfileSheet}
            aria-label={`${t('ui.profile.editProfile')}: ${title}, ${sub}`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 5h16v14H4z" />
              <path d="M8 9h8M8 13h5" />
            </svg>
            <span className="profile-chip-text">
              <span className="profile-chip-title">{title}</span>
              <span className="mono profile-chip-sub">{sub}</span>
            </span>
          </button>
        </div>
        <div className="sitem">
          <label className="eyebrow" htmlFor="profile-strip-tax">
            {t('ui.profile.taxRate')}
          </label>
          <span className="profile-pct">
            <CommitInput
              key={`tax-${taxText}-${taxRev}`}
              id="profile-strip-tax"
              initial={taxText}
              placeholder={t('ui.profile.none')}
              parse={parsePercentInput}
              onCommit={(v) => {
                // The additional rate and income limit are edited in the profile sheet; clearing
                // the base rate here must not silently throw them away, so the box is restored.
                if (v === null && (profile.taxCard?.additionalRate !== undefined || profile.taxCard?.annualIncomeLimit !== undefined)) {
                  setTaxRev((n) => n + 1);
                  return;
                }
                save({ taxCard: v === null ? undefined : { ...(profile.taxCard ?? {}), baseRate: v } });
              }}
            />
            <span aria-hidden="true">%</span>
          </span>
        </div>
        <div className="sitem">
          <label className="eyebrow" htmlFor="profile-strip-union">
            {t('ui.profile.union')}
          </label>
          <span className="profile-pct">
            <CommitInput
              key={`union-${unionText}`}
              id="profile-strip-union"
              initial={unionText}
              placeholder={
                profile.unionFeeFixedEur !== undefined ? fmtMoney(profile.unionFeeFixedEur, locale) : t('ui.profile.none')
              }
              parse={parsePercentInput}
              onCommit={(v) =>
                save(
                  v === null
                    ? { unionFeeRate: undefined }
                    : { unionFeeRate: v, unionFeeFixedEur: undefined },
                )
              }
            />
            <span aria-hidden="true">{profile.unionFeeFixedEur !== undefined && unionText === '' ? '€' : '%'}</span>
          </span>
        </div>
        <div className="sitem">
          <span className="eyebrow" id="profile-strip-years">
            {t('ui.profile.years')}
          </span>
          <YearsStepper
            labelId="profile-strip-years"
            value={profile.experienceYears}
            onChange={(n) => save({ experienceYears: n })}
          />
        </div>
        <div className="sitem">
          <span className="eyebrow">{t('ui.profile.region')}</span>
          <RegionControl regions={regions} value={profile.region} onChange={(r) => save({ region: r })} />
        </div>
        <button type="button" className="btn profile-more" onClick={openProfileSheet}>
          {t('ui.profile.moreSettings')}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
        {saveFailed && (
          <span className="profile-err" role="alert">
            {t('ui.profile.error.saveFailed')}
          </span>
        )}
      </section>

      <button type="button" className="setrow profile-setrow" onClick={openProfileSheet} aria-label={`${t('ui.profile.settings')}: ${title}, ${settingsSum}`}>
        <span className="profile-setrow-text">
          <span className="profile-setrow-title">{title}</span>
          <span className="mono profile-setrow-sub">{settingsSum}</span>
        </span>
        <span className="profile-setrow-cta">
          {t('ui.profile.settings')}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 15l6-6 6 6" />
          </svg>
        </span>
      </button>
    </>
  );
}

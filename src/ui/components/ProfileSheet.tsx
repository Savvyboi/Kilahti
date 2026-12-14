/**
 * Profile side sheet (bottom sheet on phones): TES and job, wage basis, tax
 * card and union fee, pay period. Edits go to a local draft; Save writes the
 * profile and the pay period config, Cancel discards.
 */
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { getTes, listTes, searchJobTitles } from '../../engine/tes/registry';
import type { AgeGroup, EmploymentType, FringeBenefitKind, TesSchema, UserProfile, WorkingTimeModel } from '../../engine/types';
import { useAppStore, type UiLocale } from '../../store/useAppStore';
import { fmtDate, fmtMoney } from '../lib/format';
import type { PayPeriodConfig } from '../lib/periods';
import { setPayPeriodConfig, updateProfile } from '../model/actions';
import { usePaneeli } from '../model/PaneeliContext';
import { RegionControl, Segmented, TextField, YearsStepper } from './ProfileFields';
import {
  draftWithJobTitle,
  draftWithLevel,
  draftWithTes,
  hasErrors,
  isPristineProfile,
  numberToInput,
  previewDraft,
  profileToDraft,
  rateAmountText,
  regionLabelKey,
  tesName,
  type DraftField,
  type FieldError,
  type ProfileDraft,
  type UnionMode,
} from './ProfileHelpers';
import './ProfileStrip.css';
import './ProfileSheet.css';

const WORKING_TIME_MODELS: WorkingTimeModel[] = ['GENERAL', 'PERIOD_2W', 'PERIOD_3W'];
const AGE_GROUPS: AgeGroup[] = ['UNDER_17', 'UNDER_18', '18_TO_64', '65_PLUS', 'OVER_TYEL_AGE'];
const EMPLOYMENT_TYPES: EmploymentType[] = ['HOURLY', 'MONTHLY'];
const BENEFIT_KINDS: FringeBenefitKind[] = ['LUNCH', 'PHONE', 'BIKE', 'OTHER'];
const PERIOD_KINDS: Array<PayPeriodConfig['kind']> = ['MONTH', 'HALF_MONTH', 'TWO_WEEKS'];
const UNION_MODES: Array<{ mode: UnionMode; key: string }> = [
  { mode: 'NONE', key: 'profile.unionFee.none' },
  { mode: 'RATE', key: 'profile.unionFee.rate' },
  { mode: 'FIXED', key: 'profile.unionFee.fixed' },
];

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

function normalize(s: string): string {
  return s.toLocaleLowerCase('fi').normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}

export function ProfileSheet() {
  const open = useAppStore((s) => s.isProfileSheetOpen);
  const { profile, periodConfig } = usePaneeli();
  if (!open || !profile) return null;
  return <SheetDialog profile={profile} periodConfig={periodConfig} />;
}

function SheetDialog({ profile, periodConfig }: { profile: UserProfile; periodConfig: PayPeriodConfig }) {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const close = useAppStore((s) => s.closeProfileSheet);
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  // State is initialised once per opening (this component mounts when the sheet opens).
  const [firstRun] = useState(() => isPristineProfile(profile));
  const [draft, setDraft] = useState<ProfileDraft>(() => profileToDraft(profile, periodConfig, locale));
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const tes = getTes(draft.tesId);
  const preview = useMemo(() => previewDraft(profile, draft, tes), [profile, draft, tes]);

  // Focus management: focus the dialog on open, restore the opener on close, lock page scroll.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = dialogRef.current?.querySelector<HTMLElement>('[data-autofocus]');
    (first ?? dialogRef.current)?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'Tab' || !dialogRef.current) return;
    const items = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (items.length === 0) return;
    const firstEl = items[0];
    const lastEl = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === firstEl || document.activeElement === dialogRef.current)) {
      e.preventDefault();
      lastEl.focus();
    } else if (!e.shiftKey && document.activeElement === lastEl) {
      e.preventDefault();
      firstEl.focus();
    }
  };

  const set = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const shownError = (f: DraftField): FieldError | undefined => {
    const e = preview.errors[f];
    return e && (submitted || e !== 'required') ? e : undefined;
  };

  const onSave = async () => {
    setSubmitted(true);
    if (hasErrors(preview.errors) || !preview.period) {
      requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setSaving(true);
    setSaveFailed(false);
    try {
      await updateProfile(profile, preview.patch);
      if (JSON.stringify(preview.period) !== JSON.stringify(periodConfig)) await setPayPeriodConfig(preview.period);
      close();
    } catch {
      setSaveFailed(true);
      setSaving(false);
    }
  };

  const unit = preview.rate?.unit ?? draft.employmentType;
  const unitText = unit === 'MONTHLY' ? t('ui.profile.perMonth') : t('ui.profile.perHour');

  return (
    <div
      className="scrim profile-scrim"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={dialogRef}
        className="sheet profile-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className="profile-sheet-head">
          <div className="profile-sheet-titles">
            <span className="eyebrow">{t('ui.profile.profile')}</span>
            <span id={titleId} className="profile-sheet-title">
              {t('ui.profile.sheetTitle')}
            </span>
          </div>
          <button type="button" className="ibtn" aria-label={t('ui.profile.close')} onClick={close}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="profile-sheet-body">
          {firstRun && <p className="profile-intro">{t('ui.profile.intro')}</p>}

          <JobSection draft={draft} setDraft={setDraft} tes={tes} locale={locale} />

          <section className="profile-sec" aria-labelledby={`${titleId}-wage`}>
            <h3 id={`${titleId}-wage`} className="eyebrow profile-step">
              2 · {t('ui.profile.stepWage')}
            </h3>
            <div className="profile-row">
              <div className="sitem">
                <span className="eyebrow" id={`${titleId}-years`}>
                  {t('ui.profile.years')}
                </span>
                <YearsStepper labelId={`${titleId}-years`} value={draft.experienceYears} onChange={(n) => set('experienceYears', n)} />
              </div>
              <div className="sitem">
                <span className="eyebrow">{t('ui.profile.region')}</span>
                <RegionControl regions={tes?.regions.length ? tes.regions : [draft.region]} value={draft.region} onChange={(r) => set('region', r)} />
              </div>
              <div className="sitem">
                <span className="eyebrow">{t('profile.employmentType.label')}</span>
                <Segmented
                  label={t('profile.employmentType.label')}
                  value={draft.employmentType}
                  onChange={(v) => set('employmentType', v)}
                  options={EMPLOYMENT_TYPES.map((v) => ({ value: v, label: t(`profile.employmentType.${v}`) }))}
                />
              </div>
            </div>
            <div className="profile-grid">
              <SelectField
                label={t('profile.workingTimeModel.label')}
                value={draft.workingTimeModel}
                onChange={(v) => set('workingTimeModel', v as WorkingTimeModel)}
                options={WORKING_TIME_MODELS.map((v) => ({ value: v, label: t(`profile.workingTimeModel.${v}`) }))}
              />
              {draft.workingTimeModel !== 'GENERAL' && (
                <TextField
                  label={t('ui.profile.jaksoStart')}
                  type="date"
                  value={draft.jaksoStartDate}
                  onChange={(v) => set('jaksoStartDate', v)}
                  error={shownError('jaksoStartDate')}
                  hint={t('ui.profile.jaksoStartHint')}
                />
              )}
              <TextField
                label={t('ui.profile.birthDate')}
                type="date"
                value={draft.birthDate}
                onChange={(v) => set('birthDate', v)}
                error={shownError('birthDate')}
                hint={t('ui.profile.birthDateHint')}
              />
              {draft.birthDate.trim() === '' && (
                <SelectField
                  label={t('profile.ageGroup.label')}
                  value={draft.ageGroup}
                  onChange={(v) => set('ageGroup', v as AgeGroup)}
                  options={AGE_GROUPS.map((v) => ({ value: v, label: t(`profile.ageGroup.${v}`) }))}
                />
              )}
            </div>

            <div className="profile-ratebox" aria-live="polite">
              {preview.rate ? (
                <>
                  <span className="profile-ratebox-l">
                    {preview.rate.source === 'TES' ? t('ui.profile.resolved') : t('ui.profile.resolvedRate')}{' '}
                    <span className="profile-badge">
                      {preview.rate.source === 'TES' ? t('ui.profile.sourceTes') : t('ui.profile.sourceOverride')}
                    </span>
                    {tes && preview.rate.vaativuustasoId && (
                      <span className="profile-ratebox-path">
                        {t('ui.profile.tierPath', {
                          level: (() => {
                            const vt = tes.vaativuustasot.find((v) => v.id === preview.rate?.vaativuustasoId);
                            return vt ? vt.label[locale] || vt.label.fi : preview.rate.vaativuustasoId;
                          })(),
                          years: preview.rate.tierMinYears ?? 0,
                          region: t(regionLabelKey(draft.region)),
                        })}
                      </span>
                    )}
                    {preview.rate.source === 'OVERRIDE' && preview.rate.tesMinimum !== null && (
                      <span className="profile-ratebox-path">
                        {t('ui.profile.tesMinimumWas', { rate: `${fmtMoney(preview.rate.tesMinimum, locale)} ${unitText}` })}
                      </span>
                    )}
                  </span>
                  <span className="mono profile-ratebox-v">
                    {rateAmountText(preview.rate, locale)} {unitText}
                  </span>
                </>
              ) : (
                <span className="profile-err profile-err-wide" role="alert">
                  {t('ui.profile.error.noRate')}
                </span>
              )}
            </div>

            <div className="profile-grid">
              <TextField
                label={t('ui.profile.personalBonus', { unit: unitText })}
                value={draft.personalBonus}
                onChange={(v) => set('personalBonus', v)}
                inputMode="decimal"
                placeholder={fmtMoney(0, locale)}
                error={shownError('personalBonus')}
              />
              <TextField
                label={t('ui.profile.responsibilityBonus', { unit: unitText })}
                value={draft.responsibilityBonus}
                onChange={(v) => set('responsibilityBonus', v)}
                inputMode="decimal"
                placeholder={fmtMoney(0, locale)}
                error={shownError('responsibilityBonus')}
              />
              <TextField
                label={t('ui.profile.override', { unit: unitText })}
                value={draft.override}
                onChange={(v) => set('override', v)}
                inputMode="decimal"
                placeholder={t('ui.profile.none')}
                error={shownError('override')}
              />
              <TextField
                label={t('ui.profile.startDate')}
                type="date"
                value={draft.employmentStartDate}
                onChange={(v) => set('employmentStartDate', v)}
                error={shownError('employmentStartDate')}
              />
              <TextField
                label={t('ui.profile.kta')}
                value={draft.kta}
                onChange={(v) => set('kta', v)}
                inputMode="decimal"
                placeholder={t('ui.profile.none')}
                error={shownError('kta')}
                hint={t('ui.profile.ktaHint')}
              />
            </div>
          </section>

          <section className="profile-sec" aria-labelledby={`${titleId}-tax`}>
            <h3 id={`${titleId}-tax`} className="eyebrow profile-step">
              3 · {t('ui.profile.stepTax')}
            </h3>
            <label className="profile-check">
              <input type="checkbox" checked={draft.taxOn} onChange={(e) => set('taxOn', e.target.checked)} />
              {t('ui.profile.taxToggle')}
            </label>
            <div className="profile-grid profile-grid-3">
              <TextField
                label={t('ui.profile.taxBase')}
                value={draft.taxBase}
                onChange={(v) => set('taxBase', v)}
                inputMode="decimal"
                disabled={!draft.taxOn}
                error={draft.taxOn ? shownError('taxBase') : undefined}
              />
              <TextField
                label={t('ui.profile.taxAdditional')}
                value={draft.taxAdditional}
                onChange={(v) => set('taxAdditional', v)}
                inputMode="decimal"
                disabled={!draft.taxOn}
                error={draft.taxOn ? shownError('taxAdditional') : undefined}
              />
              <TextField
                label={t('ui.profile.taxLimit')}
                value={draft.taxLimit}
                onChange={(v) => set('taxLimit', v)}
                inputMode="decimal"
                disabled={!draft.taxOn}
                error={draft.taxOn ? shownError('taxLimit') : undefined}
              />
            </div>
            <p className="profile-small">{t('profile.taxCard.help')}</p>

            <fieldset className="profile-fieldset">
              <legend className="eyebrow">{t('ui.profile.benefits')}</legend>
              {draft.benefits.map((b, i) => (
                <div key={i} className="profile-grid">
                  <SelectField
                    label={t('ui.profile.benefitKind')}
                    value={b.kind}
                    onChange={(v) => set('benefits', draft.benefits.map((x, j) => (j === i ? { ...x, kind: v as FringeBenefitKind } : x)))}
                    options={BENEFIT_KINDS.map((k) => ({ value: k, label: t(`payslip.benefit.${k.toLowerCase()}`) }))}
                  />
                  <TextField
                    label={t('ui.profile.benefitValue')}
                    value={b.value}
                    onChange={(v) => set('benefits', draft.benefits.map((x, j) => (j === i ? { ...x, value: v } : x)))}
                    inputMode="decimal"
                    error={shownError('benefits')}
                  />
                  <button type="button" className="btn btn-quiet" onClick={() => set('benefits', draft.benefits.filter((_, j) => j !== i))}>
                    {t('ui.profile.benefitRemove')}
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="btn"
                onClick={() => set('benefits', [...draft.benefits, { kind: 'PHONE', value: numberToInput(20, locale) }])}
              >
                {t('ui.profile.benefitAdd')}
              </button>
              <p className="profile-small">{t('ui.profile.benefitHint')}</p>
            </fieldset>
            <p className="profile-small">{t('ui.profile.statutory')}</p>

            <fieldset className="profile-fieldset">
              <legend className="eyebrow">{t('profile.unionFee.label')}</legend>
              <div className="profile-radios">
                {UNION_MODES.map(({ mode, key }) => (
                  <label key={mode} className="profile-check">
                    <input type="radio" name={`${titleId}-union`} checked={draft.unionMode === mode} onChange={() => set('unionMode', mode)} />
                    {t(key)}
                  </label>
                ))}
              </div>
              {draft.unionMode === 'RATE' && (
                <TextField
                  label={t('ui.profile.unionRate')}
                  value={draft.unionRate}
                  onChange={(v) => set('unionRate', v)}
                  inputMode="decimal"
                  error={shownError('unionRate')}
                />
              )}
              {draft.unionMode === 'FIXED' && (
                <TextField
                  label={t('ui.profile.unionFixed')}
                  value={draft.unionFixed}
                  onChange={(v) => set('unionFixed', v)}
                  inputMode="decimal"
                  error={shownError('unionFixed')}
                />
              )}
            </fieldset>
          </section>

          <section className="profile-sec" aria-labelledby={`${titleId}-period`}>
            <h3 id={`${titleId}-period`} className="eyebrow profile-step">
              4 · {t('ui.profile.stepPeriod')}
            </h3>
            <Segmented
              label={t('ui.profile.stepPeriod')}
              value={draft.periodKind}
              onChange={(v) => set('periodKind', v)}
              options={PERIOD_KINDS.map((v) => ({ value: v, label: t(`ui.profile.periodKind.${v}`) }))}
            />
            {draft.periodKind === 'TWO_WEEKS' && (
              <TextField
                label={t('ui.profile.periodAnchor')}
                type="date"
                value={draft.periodAnchor}
                onChange={(v) => set('periodAnchor', v)}
                error={shownError('periodAnchor')}
              />
            )}
            <TextField
              label={t('ui.profile.paydayOffset')}
              value={draft.paydayOffset}
              onChange={(v) => set('paydayOffset', v)}
              inputMode="numeric"
              placeholder="0"
              error={shownError('paydayOffset')}
              hint={t('ui.profile.paydayOffsetHint')}
            />
            <p className="profile-small">{t('ui.profile.periodHint')}</p>
          </section>
        </div>

        <div className="profile-sheet-foot">
          {saveFailed && (
            <span className="profile-err profile-err-wide" role="alert">
              {t('ui.profile.error.saveFailed')}
            </span>
          )}
          <button type="button" className="btn btn-quiet" onClick={close}>
            {t('ui.profile.cancel')}
          </button>
          <button type="button" className="btn btn-ink" disabled={saving} onClick={() => void onSave()}>
            {t('ui.profile.save')}
          </button>
        </div>
      </div>
    </div>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  const id = useId();
  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="inp profile-sans" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function JobSection({
  draft,
  setDraft,
  tes,
  locale,
}: {
  draft: ProfileDraft;
  setDraft: (fn: (d: ProfileDraft) => ProfileDraft) => void;
  tes: TesSchema | undefined;
  locale: UiLocale;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [tesQuery, setTesQuery] = useState('');
  const [jobQuery, setJobQuery] = useState('');

  const allTes = useMemo(
    () => [...listTes()].sort((a, b) => tesName(a, locale).localeCompare(tesName(b, locale), locale)),
    [locale],
  );
  const tesMatches = useMemo(() => {
    const q = normalize(tesQuery);
    if (!q) return allTes;
    return allTes.filter((x) => [x.name.fi, x.name.en, x.name.sv ?? '', x.union, x.id].some((s) => normalize(s).includes(q)));
  }, [allTes, tesQuery]);
  const jobMatches = useMemo(() => (tes ? searchJobTitles(tes, jobQuery, locale) : []), [tes, jobQuery, locale]);

  const currentLevel =
    draft.vaativuustasoId ?? tes?.vaativuustasot.find((v) => v.jobTitles.some((j) => j.id === draft.jobTitleId))?.id ?? '';

  return (
    <section className="profile-sec" aria-labelledby={`${id}-job`}>
      <h3 id={`${id}-job`} className="eyebrow profile-step">
        1 · {t('ui.profile.stepJob')}
      </h3>
      <div className="fld">
        <label htmlFor={`${id}-tesq`}>{t('ui.profile.tesSearch')}</label>
        <input
          id={`${id}-tesq`}
          data-autofocus
          className="inp profile-sans"
          type="search"
          autoComplete="off"
          value={tesQuery}
          placeholder={tes ? tesName(tes, locale) : t('profile.tesSearch')}
          onChange={(e) => setTesQuery(e.target.value)}
        />
      </div>
      <div className="profile-optlist" role="group" aria-label={t('profile.tes')}>
        {tesMatches.length === 0 && <p className="profile-small profile-empty">{t('ui.profile.tesNoMatch')}</p>}
        {tesMatches.map((x) => (
          <button
            key={x.id}
            type="button"
            className="opt"
            aria-pressed={x.id === draft.tesId}
            onClick={() => {
              setDraft((d) => (d.tesId === x.id ? d : draftWithTes(d, x)));
              setJobQuery('');
            }}
          >
            <span>{tesName(x, locale)}</span>
            <span className="profile-opt-aside">
              {x.dataQuality && <span className="profile-dq">{t(`ui.profile.dataQuality.${x.dataQuality}`)} · </span>}
              {x.union}
            </span>
          </button>
        ))}
      </div>
      {tes && (
        <div className="profile-small">
          {t('ui.profile.tesValidity', { from: fmtDate(tes.validFrom, locale), to: fmtDate(tes.validTo, locale) })}
          {tes.dataQuality && <p className="profile-dq-note">{t(`ui.profile.dataQualityNote.${tes.dataQuality}`)}</p>}
          {tes.sourceNote && (
            <details className="profile-details">
              <summary>{t('ui.profile.sourceNote')}</summary>
              <span lang="en">{tes.sourceNote}</span>
            </details>
          )}
        </div>
      )}

      {tes && (
        <>
          <div className="fld">
            <label htmlFor={`${id}-jobq`}>{t('ui.profile.jobSearch')}</label>
            <input
              id={`${id}-jobq`}
              className="inp profile-sans"
              type="search"
              autoComplete="off"
              value={jobQuery}
              onChange={(e) => setJobQuery(e.target.value)}
            />
          </div>
          <div className="profile-optlist" role="group" aria-label={t('profile.jobTitle')}>
            {jobMatches.length === 0 && <p className="profile-small profile-empty">{t('ui.profile.jobNoMatch')}</p>}
            {jobMatches.map(({ jobTitle, vaativuustaso }) => (
              <button
                key={jobTitle.id}
                type="button"
                className="opt"
                aria-pressed={jobTitle.id === draft.jobTitleId}
                onClick={() => setDraft((d) => draftWithJobTitle(d, tes, jobTitle.id))}
              >
                <span>{jobTitle[locale] || jobTitle.fi}</span>
                <span className="profile-opt-aside">{vaativuustaso.label[locale] || vaativuustaso.label.fi}</span>
              </button>
            ))}
          </div>
          <SelectField
            label={t('ui.profile.levelPick')}
            value={currentLevel}
            onChange={(v) => v && setDraft((d) => draftWithLevel(d, tes, v))}
            options={[
              ...(currentLevel ? [] : [{ value: '', label: t('ui.profile.levelNone') }]),
              ...tes.vaativuustasot.map((v) => ({ value: v.id, label: v.label[locale] || v.label.fi })),
            ]}
          />
        </>
      )}
    </section>
  );
}

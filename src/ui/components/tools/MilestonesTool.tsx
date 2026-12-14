/**
 * Milestone vault: the next experience step (kokemuslisä), the yearly review
 * of variable working hours, and a time bank / pekkaspäivät ledger.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { entriesBetween, newId } from '../../../db/database';
import { isValidIsoDate } from '../../../engine/isoDate';
import { experienceStep, hoursReview, timeBankBalance } from '../../../engine/milestones';
import type { CalendarEntry, MilestoneSettings } from '../../../engine/types';
import { todayInHelsinki, useAppStore } from '../../../store/useAppStore';
import { fmtDate, fmtHours, fmtMoney, parseDecimal } from '../../lib/format';
import { addDays } from '../../lib/time';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { updateProfile } from '../../model/actions';
import { usePaneeli } from '../../model/PaneeliContext';
import { NumField } from './shared';

const EMPTY: CalendarEntry[] = [];

function DateField({ label, value, onCommit }: { label: string; value: string | undefined; onCommit: (v: string | undefined) => void }) {
  return (
    <label className="fld">
      {label}
      <input
        className="inp"
        type="date"
        value={value ?? ''}
        onChange={(e) => {
          const v = e.target.value;
          if (v === '' || isValidIsoDate(v)) onCommit(v || undefined);
        }}
      />
    </label>
  );
}

export function MilestonesTool() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const { profile, tes } = usePaneeli();
  const today = todayInHelsinki();
  const pid = profile?.id ?? '';
  const entries = useLiveQuery(() => entriesBetween(pid, addDays(today, -366), today), [pid, today], EMPTY);
  const [draft, setDraft] = useState({ date: today, hours: '', note: '', bad: false });
  if (!profile) return null;
  const ms: MilestoneSettings = profile.milestones ?? {};
  const saveMs = (patch: Partial<MilestoneSettings>) => void updateProfile(profile, { milestones: { ...ms, ...patch } });
  const step = experienceStep(profile, tes, today);
  const review = hoursReview(entries, ms, profile.employmentStartDate, today);
  const ledger = [...(profile.timeBank ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const addRow = () => {
    const hours = parseDecimal(draft.hours);
    if (hours === null || hours === 0 || !isValidIsoDate(draft.date)) {
      setDraft((d) => ({ ...d, bad: true }));
      return;
    }
    const row = { id: newId(), date: draft.date, hours, ...(draft.note.trim() ? { note: draft.note.trim() } : {}) };
    void updateProfile(profile, { timeBank: [...(profile.timeBank ?? []), row] });
    setDraft({ date: today, hours: '', note: '', bad: false });
  };

  return (
    <>
      <section className="tools-sec">
        <h3 className="eyebrow">{t('ui.tools.msExperience')}</h3>
        <DateField label={t('ui.tools.msNextYear')} value={ms.experienceNextYearDate} onCommit={(v) => saveMs({ experienceNextYearDate: v })} />
        {step?.yearReached && <p className="tools-err">{t('ui.tools.msYearReached', { years: profile.experienceYears + 1 })}</p>}
        {step?.nextTier && (
          <p className="tools-ok">
            {t('ui.tools.msNextTier', { years: step.nextTier.minYears, date: fmtDate(step.nextTier.date, locale), rate: fmtMoney(step.nextTier.rate, locale) })}
          </p>
        )}
        {step?.soon && <p className="tools-err">{t('ui.tools.msSoon')}</p>}
        {step && !step.nextTier && <p className="tools-note">{t('ui.tools.msTopTier')}</p>}
        {!step && <p className="tools-note">{t('ui.tools.msExperienceHint')}</p>}
      </section>

      <section className="tools-sec">
        <h3 className="eyebrow">{t('ui.tools.msHours')}</h3>
        <p className="tools-note">{t('ui.tools.msHoursHint')}</p>
        <div className="tools-row">
          <NumField label={t('ui.tools.msContractHours')} value={ms.contractMinWeeklyHours} min={0} onCommit={(v) => saveMs({ contractMinWeeklyHours: v })} />
          <DateField label={t('ui.tools.msLastReview')} value={ms.lastHoursReviewDate} onCommit={(v) => saveMs({ lastHoursReviewDate: v })} />
        </div>
        <div className="tools-kpis">
          <div className="tools-kpi">
            <b>{fmtHours(review.avgWeekly6m, locale)} h</b>
            <span>{t('ui.tools.msAvg6')}</span>
          </div>
          <div className="tools-kpi">
            <b>{fmtHours(review.avgWeekly12m, locale)} h</b>
            <span>{t('ui.tools.msAvg12')}</span>
          </div>
          <div className="tools-kpi">
            <b>{review.nextReviewDate ? fmtDate(review.nextReviewDate, locale) : '—'}</b>
            <span>{t('ui.tools.msNextReview')}</span>
          </div>
        </div>
        {review.reviewDue && <p className="tools-err">{t('ui.tools.msReviewDue')}</p>}
        {review.aboveMinimum && (
          <>
            <p className="tools-ok">{t('ui.tools.msAbove', { avg: fmtHours(review.avgWeekly6m, locale), min: fmtHours(review.contractMinWeeklyHours ?? 0, locale) })}</p>
            <label className="pn-hint" htmlFor="ms-request">
              {t('ui.tools.msRequestLabel')}
            </label>
            <textarea
              id="ms-request"
              className="msg"
              readOnly
              value={t('ui.tools.msRequest', {
                avg6: fmtHours(review.avgWeekly6m, locale),
                avg12: fmtHours(review.avgWeekly12m, locale),
                min: fmtHours(review.contractMinWeeklyHours ?? 0, locale),
              })}
            />
          </>
        )}
      </section>

      <section className="tools-sec">
        <h3 className="eyebrow">{t('ui.tools.msBank')}</h3>
        <p className="tools-note">{t('ui.tools.msBankHint')}</p>
        <p className="tools-ok">{t('ui.tools.msBalance', { hours: fmtHours(timeBankBalance(profile.timeBank), locale) })}</p>
        <div className="tools-row">
          <label className="fld">
            {t('ui.tools.colDate')}
            <input className="inp" type="date" value={draft.date} onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value, bad: false }))} />
          </label>
          <label className="fld">
            {t('ui.tools.msBankHours')}
            <input
              className="inp"
              inputMode="decimal"
              aria-invalid={draft.bad || undefined}
              value={draft.hours}
              onChange={(e) => setDraft((d) => ({ ...d, hours: e.target.value, bad: false }))}
            />
          </label>
          <label className="fld">
            {t('ui.tools.msBankNote')}
            <input className="inp profile-sans" value={draft.note} onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} />
          </label>
          <button type="button" className="btn" onClick={addRow}>
            {t('ui.tools.msBankAdd')}
          </button>
        </div>
        {draft.bad && <p className="tools-err">{t('ui.tools.msBankInvalid')}</p>}
        {ledger.length > 0 && (
          <table className="tools-table">
            <tbody>
              {ledger.map((r) => (
                <tr key={r.id}>
                  <td>{fmtDate(r.date, locale)}</td>
                  <td className="r mono">
                    {r.hours > 0 ? '+' : ''}
                    {fmtHours(r.hours, locale)} h
                  </td>
                  <td>{r.note}</td>
                  <td className="r">
                    <button
                      type="button"
                      className="btn btn-quiet"
                      onClick={() => void updateProfile(profile, { timeBank: (profile.timeBank ?? []).filter((x) => x.id !== r.id) })}
                    >
                      {t('ui.tools.msBankRemove')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

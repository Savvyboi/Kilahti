/**
 * Työssäoloehto tracker: months that count toward the unemployment benefit
 * employment condition in the 28-month review window, from logged shifts by
 * payday, plus pay from other jobs typed in by month.
 */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { entriesBetween } from '../../../db/database';
import { EMPLOYMENT_CONDITION, employmentCondition } from '../../../engine/employmentCondition';
import type { CalendarEntry } from '../../../engine/types';
import { todayInHelsinki, useAppStore } from '../../../store/useAppStore';
import { fmtHours, fmtMoney, intlLocale } from '../../lib/format';
import { addDays } from '../../lib/time';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { updateProfile } from '../../model/actions';
import { paymentsForCondition } from '../../model/compute';
import { usePaneeli } from '../../model/PaneeliContext';
import { NumField } from './shared';

const EMPTY: CalendarEntry[] = [];

export function EmploymentConditionTool() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const { profile, tes, periodConfig, jaksoAnchor } = usePaneeli();
  const asOf = todayInHelsinki();
  const windowStart = `${String(Number(asOf.slice(0, 4)) - 3)}${asOf.slice(4, 7)}-01`;
  // Load a little extra before the window: paydays can come weeks after the work.
  const pid = profile?.id ?? '';
  const entries = useLiveQuery(() => entriesBetween(pid, addDays(windowStart, -70), asOf), [pid, windowStart, asOf], EMPTY);
  const payments = useMemo(
    () => (profile ? paymentsForCondition(profile, tes, entries, periodConfig, windowStart, asOf, jaksoAnchor) : []),
    [profile, tes, entries, periodConfig, windowStart, asOf, jaksoAnchor],
  );
  if (!profile) return null;
  const other = profile.otherPayByMonth ?? {};
  const result = employmentCondition({ payments, asOf, manual: other });
  const own = employmentCondition({ payments, asOf });
  const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString(intlLocale(locale), { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const setOther = (month: string, v: number | undefined) => {
    const next = { ...other };
    if (v === undefined || v === 0) delete next[month];
    else next[month] = v;
    void updateProfile(profile, { otherPayByMonth: next });
  };
  const pct = Math.min(100, (result.total / EMPLOYMENT_CONDITION.monthsRequired) * 100);

  return (
    <section className="tools-sec">
      <p className="tools-note">
        {t('ui.tools.ecHint', { full: fmtHours(EMPLOYMENT_CONDITION.fullMonthEur, locale), half: fmtHours(EMPLOYMENT_CONDITION.halfMonthEur, locale) })}
      </p>
      <div className="tools-kpis">
        <div className="tools-kpi">
          <b>
            {fmtHours(result.total, locale)} / {EMPLOYMENT_CONDITION.monthsRequired}
          </b>
          <span>{t('ui.tools.ecMonths')}</span>
        </div>
        <div className="tools-kpi">
          <b>{fmtHours(result.remaining, locale)}</b>
          <span>{result.met ? t('ui.tools.ecMet') : t('ui.tools.ecRemaining')}</span>
        </div>
        <div className="tools-kpi">
          <b>{fmtMoney(result.missingThisMonth, locale)} €</b>
          <span>{t('ui.tools.ecMissingThisMonth')}</span>
        </div>
      </div>
      <div className="tools-progress" role="progressbar" aria-valuemin={0} aria-valuemax={12} aria-valuenow={result.total} aria-label={t('ui.tools.ecMonths')}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <div className="pn-chk-scroll">
        <table className="tools-table">
          <thead>
            <tr>
              <th>{t('ui.tools.colMonth')}</th>
              <th className="r">{t('ui.tools.ecColKilahti')}</th>
              <th className="r">{t('ui.tools.ecColOther')}</th>
              <th className="r">{t('ui.tools.ecColCredit')}</th>
            </tr>
          </thead>
          <tbody>
            {[...result.months].reverse().map((m, i, arr) => {
              const ownPay = own.months[arr.length - 1 - i].pay;
              return (
                <tr key={m.month}>
                  <td>{monthName(m.month)}</td>
                  <td className="r mono">{fmtMoney(ownPay, locale)}</td>
                  <td className="r">
                    <NumField hideLabel label={t('ui.tools.ecOtherAria', { month: monthName(m.month) })} value={other[m.month]} min={0} onCommit={(v) => setOther(m.month, v)} />
                  </td>
                  <td className="r mono">{m.credit === 1 ? '1' : m.credit === 0.5 ? '½' : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="tools-note">{t('ui.tools.ecNote')}</p>
    </section>
  );
}

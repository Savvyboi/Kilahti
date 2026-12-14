/**
 * Holiday credit year tracker: which months earn annual leave (14 days or
 * 35 hours), the days earned, and the 9 % / 11.5 % lomakorvaus with a lomaraha
 * estimate.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { calculateAnnualLeave, creditYearOf } from '../../../engine/annualLeave';
import { getDb } from '../../../db/database';
import type { CalendarEntry } from '../../../engine/types';
import { useAppStore } from '../../../store/useAppStore';
import { fmtHours, fmtMoney, intlLocale } from '../../lib/format';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { usePaneeli } from '../../model/PaneeliContext';

const EMPTY: CalendarEntry[] = [];

export function AnnualLeaveTool() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const { profile, tes, focusDate } = usePaneeli();
  const [year, setYear] = useState(() => creditYearOf(focusDate));
  // Load 3 months before the credit year so sick runs and overtime weeks are known.
  const entries = useLiveQuery(
    () => getDb().entries.where('date').between(`${year}-01-01`, `${year + 1}-03-31`, true, true).toArray(),
    [year],
    EMPTY,
  );
  const result = useMemo(() => (profile ? calculateAnnualLeave({ profile, tes, entries, creditYear: year }) : null), [profile, tes, entries, year]);
  if (!result) return null;
  const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString(intlLocale(locale), { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <section className="tools-sec">
      <div className="pn-row">
        <h3 className="eyebrow">{t('ui.tools.leaveTitle', { from: year, to: year + 1 })}</h3>
        <div className="pn-btns">
          <button type="button" className="ibtn" aria-label={t('ui.tools.prevYear')} onClick={() => setYear((y) => y - 1)}>
            ‹
          </button>
          <button type="button" className="ibtn" aria-label={t('ui.tools.nextYear')} onClick={() => setYear((y) => y + 1)}>
            ›
          </button>
        </div>
      </div>
      <p className="tools-note">{t('ui.tools.leaveHint')}</p>
      <div className="tools-kpis">
        <div className="tools-kpi">
          <b>{result.fullMonths} / 12</b>
          <span>{t('ui.tools.leaveFullMonths')}</span>
        </div>
        <div className="tools-kpi">
          <b>{result.earnedDays}</b>
          <span>{t('ui.tools.leaveDays', { perMonth: fmtHours(result.daysPerMonth, locale) })}</span>
        </div>
        <div className="tools-kpi">
          <b>{fmtMoney(result.lomakorvaus, locale)} €</b>
          <span>{t('ui.tools.leaveKorvaus', { rate: fmtHours(result.lomakorvausRate * 100, locale) })}</span>
        </div>
      </div>
      <table className="tools-table">
        <thead>
          <tr>
            <th>{t('ui.tools.colMonth')}</th>
            <th className="r">{t('ui.tools.colDays')}</th>
            <th className="r">{t('ui.tools.colHours')}</th>
            <th>{t('ui.tools.colRule')}</th>
            <th className="r">€</th>
          </tr>
        </thead>
        <tbody>
          {result.months.map((m) => (
            <tr key={m.month}>
              <td>{monthName(m.month)}</td>
              <td className="r mono">{m.days}</td>
              <td className="r mono">{fmtHours(m.hours, locale)}</td>
              <td>
                {m.rule ? (
                  <span className="tools-mark">✓ {t(`ui.tools.rule.${m.rule}`)}</span>
                ) : (
                  <span>– {t('ui.tools.rule.none')}</span>
                )}
              </td>
              <td className="r mono">{fmtMoney(m.pay, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="tools-note">
        {t('ui.tools.leaveBase', { base: fmtMoney(result.lomakorvausBase, locale) })}{' '}
        {t('ui.tools.leaveLomaraha', { amount: fmtMoney(result.lomarahaEstimate, locale), rate: fmtHours(result.lomarahaRate * 100, locale) })}
      </p>
      {!result.tenureKnown && <p className="tools-note">{t('ui.tools.leaveTenureUnknown')}</p>}
      <p className="tools-note">{t('ui.tools.leave35Note')}</p>
    </section>
  );
}

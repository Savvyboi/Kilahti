/**
 * Shift-work load monitor: quick returns, long runs of night shifts and long
 * weeks, from 8 weeks back to 4 weeks ahead. Guidance, not law.
 */
import { useTranslation } from 'react-i18next';
import { entriesBetween } from '../../../db/database';
import { checkFatigue, MAX_CONSECUTIVE_NIGHTS } from '../../../engine/fatigue';
import type { CalendarEntry } from '../../../engine/types';
import { todayInHelsinki, useAppStore } from '../../../store/useAppStore';
import { fmtDate, fmtHours } from '../../lib/format';
import { addDays } from '../../lib/time';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { usePaneeli } from '../../model/PaneeliContext';

const EMPTY: CalendarEntry[] = [];

export function WellbeingTool() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const today = todayInHelsinki();
  const start = addDays(today, -56);
  const end = addDays(today, 28);
  const pid = usePaneeli().profile?.id ?? '';
  const entries = useLiveQuery(() => entriesBetween(pid, addDays(start, -7), addDays(end, 7)), [pid, start, end], EMPTY);
  const findings = checkFatigue(entries, start, end);
  const count = (code: string) => findings.filter((f) => f.code === code).length;

  return (
    <section className="tools-sec">
      <p className="tools-note">{t('ui.tools.fatigueHint', { from: fmtDate(start, locale), to: fmtDate(end, locale) })}</p>
      <div className="tools-kpis">
        <div className="tools-kpi">
          <b>{count('QUICK_RETURN')}</b>
          <span>{t('ui.tools.fatigueQuick')}</span>
        </div>
        <div className="tools-kpi">
          <b>{count('NIGHT_RUN')}</b>
          <span>{t('ui.tools.fatigueNights', { max: MAX_CONSECUTIVE_NIGHTS })}</span>
        </div>
        <div className="tools-kpi">
          <b>{count('LONG_WEEK')}</b>
          <span>{t('ui.tools.fatigueWeeks')}</span>
        </div>
      </div>
      {findings.length === 0 ? (
        <p className="tools-ok">{t('ui.tools.fatigueNone')}</p>
      ) : (
        <ul className="pn-warn">
          {findings.map((f) => (
            <li key={`${f.code}-${f.date}`}>
              {t(`ui.tools.fatigue_${f.code}`, {
                date: fmtDate(f.date, locale),
                value: f.code === 'NIGHT_RUN' ? String(f.value) : fmtHours(Math.round((f.value / 60) * 10) / 10, locale),
              })}
            </li>
          ))}
        </ul>
      )}
      <p className="tools-note">{t('ui.tools.fatigueSource')}</p>
    </section>
  );
}

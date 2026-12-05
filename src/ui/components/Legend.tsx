import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../store/useAppStore';
import { fmtRangeShort } from '../lib/format';
import { usePaneeli } from '../model/PaneeliContext';
import './Calendar.css';

const ITEMS = [
  { cls: 'pill p-work', letter: 'A' },
  { cls: 'pill p-work', letter: 'I' },
  { cls: 'pill p-work', letter: 'Y' },
  { cls: 'pill p-sick', letter: 'S' },
  { cls: 'pill p-hol', letter: 'V' },
  { cls: 'pill p-paid', letter: 'P' },
  { cls: 'pill p-unpaid', letter: '0' },
] as const;

/** Legend under the calendar: shift letters, absences and the difference flag. */
export function Legend() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const { period } = usePaneeli();
  return (
    <div className="cal-legend" role="group" aria-label={t('ui.calendar.legend.label')}>
      <span className="cal-legend-per">
        <span className="cal-legend-box" aria-hidden="true" />
        {t('ui.calendar.period')} <span className="mono">{fmtRangeShort(period.start, period.end, locale)}</span>
      </span>
      {ITEMS.map((it) => (
        <span key={it.letter} className={`${it.cls} cal-legend-pill`}>
          <span className="lt">{it.letter}</span>
          {t(`ui.calendar.legend.${it.letter}`)}
        </span>
      ))}
      <span className="cal-legend-text">
        {ITEMS.map((it) => `${it.letter} ${t(`ui.calendar.legend.${it.letter}`)}`).join(' · ')}
      </span>
      <span className="cal-legend-flag">
        <span className="flag" aria-hidden="true">
          !
        </span>
        {t('ui.calendar.legend.flag')}
      </span>
    </div>
  );
}

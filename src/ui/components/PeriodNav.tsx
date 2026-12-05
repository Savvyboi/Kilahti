/** Pay-period heading with previous / next buttons, shared by the Jakso and Tarkistus tabs. */
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../store/useAppStore';
import { fmtRange } from '../lib/format';
import { nextPeriod, previousPeriod } from '../lib/periods';
import { usePaneeli } from '../model/PaneeliContext';

export function PeriodNav() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const setSelectedDate = useAppStore((s) => s.setSelectedDate);
  const { period, periodConfig } = usePaneeli();
  return (
    <div className="pn-row">
      <h2 className="pn-h2" aria-live="polite">
        {t('ui.panel.period')} {fmtRange(period.start, period.end, locale)}
      </h2>
      <div className="pn-btns">
        <button
          type="button"
          className="ibtn"
          aria-label={t('ui.panel.prevPeriod')}
          onClick={() => setSelectedDate(previousPeriod(period, periodConfig).start)}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 6l-6 6 6 6" />
          </svg>
        </button>
        <button
          type="button"
          className="ibtn"
          aria-label={t('ui.panel.nextPeriod')}
          onClick={() => setSelectedDate(nextPeriod(period, periodConfig).start)}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      </div>
    </div>
  );
}

/**
 * The data panel: top figures (gross / net / paid hours) and the
 * Päivä / Jakso / Tarkistus tabs.
 */
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PANEL_TABS, useAppStore, type PanelTab } from '../../store/useAppStore';
import { fmtDayMonth, fmtHours, fmtMoney } from '../lib/format';
import { isoWeekday } from '../lib/time';
import { usePaneeli } from '../model/PaneeliContext';
import { CheckTab } from './CheckTab';
import { DayTab } from './DayTab';
import { PeriodTab } from './PeriodTab';
import './Panel.css';

const TAB_ID = (tab: PanelTab) => `panel-tab-${tab}`;
const PANE_ID = (tab: PanelTab) => `panel-pane-${tab}`;

export function DataPanel() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const panelTab = useAppStore((s) => s.panelTab);
  const setPanelTab = useAppStore((s) => s.setPanelTab);
  const { result, focusDate } = usePaneeli();
  const tabRefs = useRef<Record<PanelTab, HTMLButtonElement | null>>({ day: null, period: null, check: null });

  const payslip = result.payslip;
  const gross = payslip ? `${fmtMoney(payslip.grossPay, locale)} €` : '—';
  const net = payslip?.netPay !== undefined ? `${fmtMoney(payslip.netPay, locale)} €` : '—';
  const nFlag = result.flaggedKeys.size;
  const selShort = `${t(`weekdayShort.${isoWeekday(focusDate)}`)} ${fmtDayMonth(focusDate, locale)}`;

  const select = (tab: PanelTab, focus = false) => {
    setPanelTab(tab);
    if (focus) tabRefs.current[tab]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = PANEL_TABS.indexOf(panelTab);
    let next: PanelTab | null = null;
    if (e.key === 'ArrowRight') next = PANEL_TABS[(i + 1) % PANEL_TABS.length];
    else if (e.key === 'ArrowLeft') next = PANEL_TABS[(i - 1 + PANEL_TABS.length) % PANEL_TABS.length];
    else if (e.key === 'Home') next = PANEL_TABS[0];
    else if (e.key === 'End') next = PANEL_TABS[PANEL_TABS.length - 1];
    if (next) {
      e.preventDefault();
      select(next, true);
    }
  };

  const tabLabel: Record<PanelTab, ReactNode> = {
    day: (
      <>
        {t('ui.panel.tabDay')} <span className="mono pn-tabdate">{selShort}</span>
      </>
    ),
    period: t('ui.panel.tabPer'),
    check: (
      <>
        {t('ui.panel.tabChk')}
        {nFlag > 0 && (
          <span className="flag pn-badge" aria-label={t('ui.panel.diffCount', { count: nFlag })}>
            {nFlag}
          </span>
        )}
      </>
    ),
  };

  return (
    <section className="panel pn" aria-label={t('ui.panel.panelLabel')}>
      <div className="pn-figs">
        <div className="fig">
          <span className="eyebrow">{t('ui.panel.gross')}</span>
          <b>{gross}</b>
        </div>
        <div className="fig">
          <span className="eyebrow">{t('ui.panel.net')}</span>
          <b>{net}</b>
        </div>
        <div className="fig pn-fig-h">
          <span className="eyebrow">{t('ui.panel.hoursFig')}</span>
          <b>{fmtHours(result.paidHours, locale)} h</b>
        </div>
      </div>
      <div className="ptabs" role="tablist" aria-label={t('ui.panel.panelLabel')} onKeyDown={onKeyDown}>
        {PANEL_TABS.map((tab) => (
          <button
            key={tab}
            ref={(el) => {
              tabRefs.current[tab] = el;
            }}
            type="button"
            className="ptab"
            role="tab"
            id={TAB_ID(tab)}
            aria-selected={panelTab === tab}
            aria-controls={PANE_ID(tab)}
            tabIndex={panelTab === tab ? 0 : -1}
            onClick={() => select(tab)}
          >
            {tabLabel[tab]}
          </button>
        ))}
      </div>
      {PANEL_TABS.map((tab) => (
        <div
          key={tab}
          className="pbody"
          role="tabpanel"
          id={PANE_ID(tab)}
          aria-labelledby={TAB_ID(tab)}
          hidden={panelTab !== tab}
          tabIndex={0}
        >
          {panelTab === tab && tab === 'day' && <DayTab />}
          {panelTab === tab && tab === 'period' && <PeriodTab />}
          {panelTab === tab && tab === 'check' && <CheckTab />}
        </div>
      ))}
    </section>
  );
}

/**
 * 24 h track for one day: the shift bar (part past midnight dashed), the
 * bonus-window lane (pattern swatches) and a legend.
 */
import { useTranslation } from 'react-i18next';
import type { CalendarEntry, TesSchema } from '../../engine/types';
import { useAppStore } from '../../store/useAppStore';
import { fmtDayMonth } from '../lib/format';
import { isoWeekday } from '../lib/time';
import { makeLabelFn } from './PanelLabels';
import { dayTimeline, pct } from './PanelModel';

interface Props {
  date: string;
  entries: CalendarEntry[];
  tes: TesSchema | undefined;
  region?: string;
}

export function DayTimeline({ date, entries, tes, region }: Props) {
  const { t, i18n } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const label = makeLabelFn(t, i18n);
  const model = dayTimeline(date, entries, tes, region !== undefined ? { region } : {});
  const shortDate = (d: string) => `${t(`weekdayShort.${isoWeekday(d)}`)} ${fmtDayMonth(d, locale)}`;

  return (
    <div className="pn-tl">
      <span className="eyebrow">{t('ui.panel.bar')}</span>
      <div className="track">
        {model.bars.map((b) => {
          const text =
            b.kind === 'main'
              ? `${b.from}–${b.to}`
              : b.kind === 'spill'
                ? t('ui.panel.spillTo', { date: shortDate(b.date), time: b.to })
                : t('ui.panel.ghostFrom', { date: shortDate(b.date) });
          return (
            <span
              key={`${b.kind}-${b.entryId}`}
              className={b.kind === 'main' ? 'sbar' : 'sbar spill'}
              style={{ left: `${pct(b.start)}%`, width: `${pct(b.end) - pct(b.start)}%` }}
              title={t('ui.panel.shiftAria', { from: b.from, to: b.to })}
            >
              {text}
            </span>
          );
        })}
        {model.bars.length > 0 && (
          <span className="sr-only">
            {model.bars
              .filter((b) => b.kind !== 'spill')
              .map((b) => t('ui.panel.shiftAria', { from: b.from, to: b.to }))
              .join(', ')}
          </span>
        )}
      </div>
      <div className="lane" aria-hidden="true">
        {model.segs.map((g, i) => (
          <span
            key={`${g.cls}-${g.start}-${i}`}
            className={`seg ${g.cls}`}
            style={{ left: `${pct(g.start)}%`, width: `${pct(g.end) - pct(g.start)}%` }}
          />
        ))}
      </div>
      <div className="ticks mono" aria-hidden="true">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
      {model.legend.length > 0 && (
        <ul className="pn-legend">
          {model.legend.map((l) => (
            <li key={`${l.cls}-${l.labelKey}`}>
              <span className={`sw ${l.cls}`} aria-hidden="true" /> {label(l.labelKey)} {l.ranges}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { CalendarEntry } from '../../engine/types';
import { todayInHelsinki, useAppStore, type UiLocale } from '../../store/useAppStore';
import { fmtDate, fmtHours, fmtMoney, fmtRange, fmtRangeShort } from '../lib/format';
import { inRange } from '../lib/periods';
import { addDays } from '../lib/time';
import { usePaneeli } from '../model/PaneeliContext';
import type { DayResult } from '../model/compute';
import { dateForKey, entryPill, holidayMap, overnightSpill, periodRows, shortTime, sortEntries } from './CalendarModel';
import './Calendar.css';

const intlLocale = (l: UiLocale) => (l === 'fi' ? 'fi-FI' : 'en-GB');

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function monthTitle(month: string, locale: UiLocale): string {
  const d = new Date(`${month}-15T12:00:00Z`);
  return capitalize(new Intl.DateTimeFormat(intlLocale(locale), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d));
}

function weekdayName(date: string, locale: UiLocale, style: 'short' | 'long'): string {
  const d = new Date(`${date}T12:00:00Z`);
  const s = new Intl.DateTimeFormat(intlLocale(locale), { weekday: style, timeZone: 'UTC' }).format(d);
  return style === 'long' ? capitalize(s) : s;
}

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === 'left' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
    </svg>
  );
}

interface CellProps {
  date: string;
  month: string;
  locale: UiLocale;
  selected: boolean;
  isToday: boolean;
  inPeriod: boolean;
  tabbable: boolean;
  day: DayResult | undefined;
  previousDay: CalendarEntry[] | undefined;
  holidayKey: string | undefined;
  flagged: boolean;
  onPick: (date: string) => void;
  onKeyDown: (ev: KeyboardEvent<HTMLButtonElement>, date: string) => void;
  register: (date: string, el: HTMLButtonElement | null) => void;
}

function DayCell(p: CellProps) {
  const { t } = useTranslation();
  const inMonth = p.date.slice(0, 7) === p.month;
  const entries = p.day ? sortEntries(p.day.entries) : [];
  const pills = entries.map((e) => ({ id: e.id, ...entryPill(e) }));
  const spill = overnightSpill(p.date, p.previousDay);
  const holidayName = p.holidayKey ? t(p.holidayKey) : '';

  const pillText = (pl: (typeof pills)[number]) =>
    pl.type === 'WORK_SHIFT' ? (pl.time ?? '') : t(`ui.calendar.abs.${pl.type}`);
  const pillAria = (pl: (typeof pills)[number]) =>
    pl.type === 'WORK_SHIFT' ? `${t(`ui.calendar.shift.${pl.letter}`)} ${pl.time ?? ''}`.trim() : t(`entryType.${pl.type}`);

  const amountText = p.day
    ? p.day.paidHours > 0
      ? `${fmtHours(p.day.paidHours, p.locale)} h · ${fmtMoney(p.day.amount, p.locale)}`
      : fmtMoney(p.day.amount, p.locale)
    : '';

  const aria = [
    `${weekdayName(p.date, p.locale, 'long')} ${fmtDate(p.date, p.locale)}`,
    holidayName,
    ...pills.map(pillAria),
    spill ? `${t('ui.calendar.ghost')} 00–${shortTime(spill)}` : '',
    amountText ? `${amountText} €` : '',
    p.flagged ? t('ui.calendar.flagAria') : '',
  ]
    .filter(Boolean)
    .join(', ');

  const cls =
    'cell' +
    (inMonth ? ' nov' : '') +
    (p.inPeriod ? ' in-per' : '') +
    (p.selected ? ' sel' : '') +
    (p.isToday ? ' cal-today' : '');

  return (
    <button
      type="button"
      ref={(el) => p.register(p.date, el)}
      className={cls}
      aria-label={aria}
      aria-pressed={p.selected}
      aria-current={p.isToday ? 'date' : undefined}
      tabIndex={p.tabbable ? 0 : -1}
      onClick={() => p.onPick(p.date)}
      onKeyDown={(ev) => p.onKeyDown(ev, p.date)}
    >
      <span className="dnum mono">{Number(p.date.slice(8, 10))}</span>
      {p.flagged && (
        <span className="cflag" aria-hidden="true">
          <svg className="cal-flag-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v9" />
            <path d="M12 19h.01" />
          </svg>
          <span className="cal-flag-mini">!</span>
        </span>
      )}
      {p.holidayKey && (
        <>
          <span className="htag">{t('ui.calendar.holTag')}</span>
          <span className="cal-holname">{holidayName}</span>
        </>
      )}
      {pills.map((pl) => (
        <span key={pl.id} className={pl.cls}>
          <span className="lt">{pl.letter}</span>
          <span className="cal-ptxt">{pillText(pl)}</span>
        </span>
      ))}
      {spill && (
        <>
          <span className="ghost">
            {t('ui.calendar.ghost')} 00–{shortTime(spill)}
          </span>
          <span className="gmini" aria-hidden="true" />
        </>
      )}
      {p.day && <span className="camt mono cal-amt">{amountText}</span>}
    </button>
  );
}

export function Calendar() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const month = useAppStore((s) => s.selectedMonth);
  const selectedDate = useAppStore((s) => s.selectedDate);
  const setSelectedDate = useAppStore((s) => s.setSelectedDate);
  const setPanelTab = useAppStore((s) => s.setPanelTab);
  const goToPreviousMonth = useAppStore((s) => s.goToPreviousMonth);
  const goToNextMonth = useAppStore((s) => s.goToNextMonth);
  const goToToday = useAppStore((s) => s.goToToday);
  const { weeks, weekTotals, days, period, focusDate, result } = usePaneeli();

  const today = todayInHelsinki();
  const rows = useMemo(() => periodRows(weeks, period), [weeks, period]);
  const holidays = useMemo(() => holidayMap(weeks.flat()), [weeks]);
  const gridDates = useMemo(() => new Set(weeks.flat()), [weeks]);
  const tabbableDate = gridDates.has(focusDate) ? focusDate : weeks[0][0];

  const cellRefs = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<string | null>(null);

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    const el = cellRefs.current.get(target);
    if (el) {
      pendingFocus.current = null;
      el.focus();
    }
  });

  const register = (date: string, el: HTMLButtonElement | null) => {
    if (el) cellRefs.current.set(date, el);
    else cellRefs.current.delete(date);
  };

  const pick = (date: string) => {
    // A click inside the shown period opens that day; a click outside it moves the
    // period, and the Jakso / Tarkistus tab stays open on the new period.
    const samePeriod = date >= period.start && date <= period.end;
    setSelectedDate(date);
    if (samePeriod) setPanelTab('day');
  };

  const onKeyDown = (ev: KeyboardEvent<HTMLButtonElement>, date: string) => {
    const next = dateForKey(date, ev.key);
    if (!next) return;
    ev.preventDefault();
    pendingFocus.current = next;
    setSelectedDate(next);
    const el = cellRefs.current.get(next);
    if (el) {
      pendingFocus.current = null;
      el.focus();
    }
  };

  const title = monthTitle(month, locale);
  const periodShort = fmtRangeShort(period.start, period.end, locale);

  return (
    <section className="cal-wrap" aria-label={t('ui.calendar.gridLabel', { month: title })}>
      <div className="cal-nav">
        <div className="cal-nav-month">
          <button type="button" className="ibtn cal-navbtn" aria-label={t('ui.calendar.prevMonth')} onClick={goToPreviousMonth}>
            <Chevron dir="left" />
          </button>
          <h1 className="cal-title" aria-live="polite">
            {title}
          </h1>
          <button type="button" className="ibtn cal-navbtn" aria-label={t('ui.calendar.nextMonth')} onClick={goToNextMonth}>
            <Chevron dir="right" />
          </button>
          <button
            type="button"
            className="btn btn-quiet cal-todaybtn"
            onClick={() => {
              goToToday();
              setPanelTab('day');
            }}
          >
            {t('ui.calendar.today')}
          </button>
        </div>
        <span className="cal-period">
          {t('ui.calendar.period')} <span className="mono cal-period-dates">{fmtRange(period.start, period.end, locale)}</span>
        </span>
      </div>

      <div className="cal cal-scroll">
        <div className="cal-inner">
          <div className="whead" aria-hidden="true">
            {weeks[0].map((d) => (
              <span key={d}>{weekdayName(d, locale, 'short')}</span>
            ))}
            <span className="cal-whead-week">
              <span className="cal-wide">{t('ui.calendar.week')}</span>
              <span className="cal-narrow">{t('ui.calendar.wk')}</span>
            </span>
          </div>
          {weeks.map((week, wi) => {
            const row = rows[wi];
            const tot = weekTotals[wi];
            const hasData = week.some((d) => days.has(d));
            return (
              <div key={week[0]} className={row.cls}>
                {row.isFirstPeriodRow && (
                  <span className="ptag" aria-hidden="true">
                    {t('ui.calendar.period')} {periodShort}
                  </span>
                )}
                {week.map((date) => (
                  <DayCell
                    key={date}
                    date={date}
                    month={month}
                    locale={locale}
                    selected={selectedDate === date}
                    isToday={date === today}
                    inPeriod={inRange(date, period)}
                    tabbable={date === tabbableDate}
                    day={days.get(date)}
                    previousDay={days.get(addDays(date, -1))?.entries}
                    holidayKey={holidays.get(date)}
                    flagged={result.flaggedDates.has(date)}
                    onPick={pick}
                    onKeyDown={onKeyDown}
                    register={register}
                  />
                ))}
                <div
                  className="wtot"
                  role="note"
                  aria-label={
                    hasData
                      ? t('ui.calendar.weekAria', {
                          week: tot.isoWeek,
                          hours: fmtHours(tot.paidHours, locale),
                          amount: fmtMoney(tot.amount, locale),
                        })
                      : t('ui.calendar.weekEmptyAria', { week: tot.isoWeek })
                  }
                >
                  <span className="eyebrow cal-wide">
                    {t('ui.calendar.wk')} {tot.isoWeek}
                  </span>
                  <span className="mono cal-wtot-h">{hasData ? `${fmtHours(tot.paidHours, locale)} h` : '—'}</span>
                  {hasData && (
                    <>
                      <span className="mono cal-wtot-e cal-wide">{fmtMoney(tot.amount, locale)} €</span>
                      <span className="mono cal-wtot-e cal-narrow">{Math.round(tot.amount)} €</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

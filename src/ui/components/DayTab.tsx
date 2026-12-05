/**
 * Päivä tab: edit the focused day's entry (saved immediately), its 24 h
 * timeline and the day's pay rows.
 */
import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { CalendarEntry, CalendarEntryType } from '../../engine/types';
import type { ShiftTemplate } from '../../db/database';
import { useAppStore } from '../../store/useAppStore';
import { fmtDate, fmtDayMonth, fmtHours, fmtMoney, parseDecimal } from '../lib/format';
import { addDays, isoToHhmm, isoWeekday, minutesFromDayStart, normalizeHhmm, shiftIsoRange } from '../lib/time';
import { saveDay, type DayDraft } from '../model/actions';
import { usePaneeli } from '../model/PaneeliContext';
import { DayTimeline } from './DayTimeline';
import { makeLabelFn } from './PanelLabels';
import { lineBasis, primaryEntry } from './PanelModel';

type TypeChoice = CalendarEntryType | 'OFF';
const TYPE_CHOICES: TypeChoice[] = ['WORK_SHIFT', 'SICK_LEAVE', 'ANNUAL_LEAVE', 'PAID_ABSENCE', 'UNPAID_LEAVE', 'OFF'];

type Field = 'start' | 'end' | 'brk' | 'hours';
type Fields = Record<Field, string>;
type Errors = Partial<Record<Field, string>>;

function fieldsFrom(e: CalendarEntry | undefined): Fields {
  return {
    start: e?.startIso ? isoToHhmm(e.startIso) : '',
    end: e?.endIso ? isoToHhmm(e.endIso) : '',
    brk: e?.type === 'WORK_SHIFT' ? String(e.unpaidBreakMinutes ?? 0) : '',
    hours: e?.paidHoursOverride !== undefined ? String(e.paidHoursOverride) : '',
  };
}

function entrySig(date: string, e: CalendarEntry | undefined): string {
  return e ? `${date}|${e.id}|${e.type}|${e.startIso ?? ''}|${e.endIso ?? ''}|${e.unpaidBreakMinutes ?? ''}|${e.paidHoursOverride ?? ''}` : `${date}|-`;
}

function parseBreak(s: string): number | null {
  const v = s.trim();
  if (v === '') return 0;
  return /^\d{1,3}$/.test(v) ? Number(v) : null;
}

function parseHours(s: string): number | null {
  const v = parseDecimal(s);
  return v !== null && v >= 0 && v <= 24 ? v : null;
}

const tplLetter = (tpl: ShiftTemplate) => (tpl.name.trim()[0] ?? '?').toUpperCase();

export function DayTab() {
  const { t, i18n } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const setSelectedDate = useAppStore((s) => s.setSelectedDate);
  const setPanelTab = useAppStore((s) => s.setPanelTab);
  const { focusDate: date, entries, templates, tes, profile, days, result } = usePaneeli();
  const label = makeLabelFn(t, i18n);

  const primary = primaryEntry(entries, date);
  const curType: TypeChoice = primary?.type ?? 'OFF';
  const sig = entrySig(date, primary);

  // Local draft so typing is not janky; re-synced when the stored entry changes
  // (fields the user is still editing are kept).
  const [draft, setDraft] = useState<{ sig: string; fields: Fields; dirty: Set<Field>; errors: Errors }>(() => ({
    sig,
    fields: fieldsFrom(primary),
    dirty: new Set(),
    errors: {},
  }));
  const [saveError, setSaveError] = useState(false);
  if (draft.sig !== sig) {
    const fresh = fieldsFrom(primary);
    const sameDay = draft.sig.split('|')[0] === date;
    const fields = { ...fresh };
    if (sameDay) for (const f of draft.dirty) fields[f] = draft.fields[f];
    setDraft({ sig, fields, dirty: sameDay ? draft.dirty : new Set(), errors: sameDay ? draft.errors : {} });
  }

  const persist = (d: DayDraft) => {
    setSaveError(false);
    const next: DayDraft = d.type !== 'OFF' && primary?.notes ? { ...d, notes: primary.notes } : d;
    saveDay(date, next, primary).catch((err: unknown) => {
      console.error('[kilahti] saving day failed', err);
      setSaveError(true);
    });
  };

  const defaultHours = tes ? Math.round((tes.standardWeeklyHours / 5) * 100) / 100 : 7.5;

  const pickType = (type: TypeChoice) => {
    if (type === curType) return;
    if (type === 'OFF') return persist({ type: 'OFF' });
    if (type === 'WORK_SHIFT') {
      const tpl = templates[0];
      return persist({
        type: 'WORK_SHIFT',
        start: tpl?.startTime ?? '07:00',
        end: tpl?.endTime ?? '15:00',
        breakMinutes: tpl?.unpaidBreakMinutes ?? 30,
      });
    }
    persist({ type, hours: primary?.paidHoursOverride ?? defaultHours });
  };

  const pickTemplate = (tpl: ShiftTemplate) =>
    persist({ type: 'WORK_SHIFT', start: tpl.startTime, end: tpl.endTime, breakMinutes: tpl.unpaidBreakMinutes });

  const setField = (f: Field, value: string) =>
    setDraft((d) => ({ ...d, fields: { ...d.fields, [f]: value }, dirty: new Set(d.dirty).add(f) }));

  const commitShift = (field: Field) => {
    const { fields } = draft;
    const start = normalizeHhmm(fields.start);
    const end = normalizeHhmm(fields.end);
    const brk = parseBreak(fields.brk);
    const errors: Errors = { ...draft.errors };
    const check = (f: Field, ok: boolean, msg: string) => {
      if (f === field || errors[f]) errors[f] = ok ? undefined : msg;
    };
    check('start', start !== null, t('validation.invalidTime'));
    check('end', end !== null, t('validation.invalidTime'));
    check('brk', brk !== null, t('ui.panel.invalidBreak'));
    if (start !== null && end !== null && start === end && (field === 'start' || field === 'end')) {
      errors[field] = t('ui.panel.sameStartEnd');
    }
    // The break must leave some paid time: the engine would silently clamp it to the shift.
    const shiftMinutes =
      start !== null && end !== null && start !== end
        ? (() => {
            const { startIso, endIso } = shiftIsoRange(date, start, end);
            return Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60000);
          })()
        : null;
    const breakTooLong = brk !== null && shiftMinutes !== null && brk >= shiftMinutes;
    if (breakTooLong) errors.brk = t('ui.panel.breakTooLong');
    else if (field !== 'brk' && errors.brk === t('ui.panel.breakTooLong')) errors.brk = undefined;
    const valid = start !== null && end !== null && brk !== null && start !== end && !breakTooLong;
    const nextFields = { ...fields };
    if (start !== null) nextFields.start = start;
    if (end !== null) nextFields.end = end;
    if (brk !== null) nextFields.brk = String(brk);
    setDraft((d) => ({ ...d, fields: nextFields, dirty: valid ? new Set() : d.dirty, errors: valid ? {} : errors }));
    if (!valid) return;
    const cur = fieldsFrom(primary);
    if (primary?.type === 'WORK_SHIFT' && cur.start === start && cur.end === end && cur.brk === String(brk)) return;
    persist({ type: 'WORK_SHIFT', start, end, breakMinutes: brk });
  };

  const commitHours = () => {
    if (curType === 'OFF' || curType === 'WORK_SHIFT') return;
    const hours = parseHours(draft.fields.hours);
    if (hours === null) {
      setDraft((d) => ({ ...d, errors: { ...d.errors, hours: t('ui.panel.invalidHours') } }));
      return;
    }
    setDraft((d) => ({ ...d, fields: { ...d.fields, hours: String(hours) }, dirty: new Set(), errors: {} }));
    if (primary?.paidHoursOverride === hours) return;
    persist({ type: curType, hours });
  };

  const onEnter = (commit: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
    }
  };

  const shiftInput = (f: 'start' | 'end' | 'brk', labelText: string, inputMode: 'numeric' | 'text') => {
    const errId = `pn-day-${f}-err`;
    return (
      <label className="fld">
        {labelText}
        <input
          className="inp"
          inputMode={inputMode}
          autoComplete="off"
          value={draft.fields[f]}
          aria-invalid={draft.errors[f] ? true : undefined}
          aria-describedby={draft.errors[f] ? errId : undefined}
          onChange={(e) => setField(f, e.target.value)}
          onBlur={() => commitShift(f)}
          onKeyDown={onEnter(() => commitShift(f))}
        />
        {draft.errors[f] && (
          <span id={errId} className="pn-err">
            {draft.errors[f]}
          </span>
        )}
      </label>
    );
  };

  // ---- the day's figures ---------------------------------------------------
  const dayResult = days.get(date);
  const rows = dayResult?.lines ?? [];
  const units = { d: t('ui.panel.units.d'), month: t('ui.panel.units.month') };
  const warnings = (dayResult?.payslip?.warnings ?? []).filter((w) => !w.date || w.date === date);
  const uniqueWarnings = [...new Map(warnings.map((w) => [w.messageKey, w])).values()];
  const flagged = result.flaggedDates.has(date);
  const flaggedItems = [...new Set(rows.filter((l) => result.flaggedKeys.has(l.key)).map((l) => label(l.labelKey, l.key)))];

  const prev = addDays(date, -1);
  const ghost = !primary
    ? entries.find((e) => e.date === prev && e.type === 'WORK_SHIFT' && e.endIso && minutesFromDayStart(date, e.endIso) > 0)
    : undefined;
  const emptyText = ghost
    ? t('ui.panel.ghostEmpty', { time: isoToHhmm(ghost.endIso!), date: fmtDayMonth(prev, locale) })
    : t('ui.panel.noEntry');

  const weekday = t(`weekday.${isoWeekday(date)}`);
  const title = `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${fmtDate(date, locale)}`;

  return (
    <div className="pn-stack">
      <div className="pn-row">
        <h2 className="pn-h2" aria-live="polite">
          {title}
        </h2>
        <div className="pn-btns">
          <button type="button" className="ibtn" aria-label={t('ui.panel.prevDay')} onClick={() => setSelectedDate(prev)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <button type="button" className="ibtn" aria-label={t('ui.panel.nextDay')} onClick={() => setSelectedDate(addDays(date, 1))}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>

      <div className="pn-group" role="group" aria-labelledby="pn-day-type">
        <span className="eyebrow" id="pn-day-type">
          {t('ui.panel.type')}
        </span>
        <div className="pn-wrap">
          {TYPE_CHOICES.map((ty) => (
            <button key={ty} type="button" className="typeb" aria-pressed={curType === ty} onClick={() => pickType(ty)}>
              {t(`ui.panel.types.${ty}`)}
            </button>
          ))}
        </div>
      </div>

      {curType === 'WORK_SHIFT' && (
        <>
          {templates.length > 0 && (
            <div className="pn-group" role="group" aria-labelledby="pn-day-tpl">
              <span className="eyebrow" id="pn-day-tpl">
                {t('ui.panel.templates')}
              </span>
              <div className="pn-tpls">
                {templates.map((tpl) => {
                  const pressed =
                    !!primary?.startIso &&
                    !!primary.endIso &&
                    isoToHhmm(primary.startIso) === tpl.startTime &&
                    isoToHhmm(primary.endIso) === tpl.endTime;
                  return (
                    <button key={tpl.id} type="button" className="tplb" aria-pressed={pressed} onClick={() => pickTemplate(tpl)}>
                      <span className="lt" aria-hidden="true">
                        {tplLetter(tpl)}
                      </span>
                      <span className="pn-tpltxt">
                        <span className="pn-tplname">{tpl.name}</span>
                        <span className="mono pn-tpltime">
                          {tpl.startTime.slice(0, 2)}–{tpl.endTime.slice(0, 2)}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="pn-grid3">
            {shiftInput('start', t('ui.panel.start'), 'text')}
            {shiftInput('end', t('ui.panel.end'), 'text')}
            {shiftInput('brk', t('ui.panel.brk'), 'numeric')}
          </div>
        </>
      )}

      {curType !== 'WORK_SHIFT' && curType !== 'OFF' && (
        <label className="fld pn-hours">
          {t('ui.panel.absHours')}
          <input
            className="inp"
            inputMode="decimal"
            autoComplete="off"
            value={draft.fields.hours}
            aria-invalid={draft.errors.hours ? true : undefined}
            aria-describedby={draft.errors.hours ? 'pn-day-hours-err' : undefined}
            onChange={(e) => setField('hours', e.target.value)}
            onBlur={commitHours}
            onKeyDown={onEnter(commitHours)}
          />
          {draft.errors.hours && (
            <span id="pn-day-hours-err" className="pn-err">
              {draft.errors.hours}
            </span>
          )}
        </label>
      )}

      {saveError && (
        <p className="pn-err" role="alert">
          {t('ui.panel.saveFailed')}
        </p>
      )}

      <DayTimeline date={date} entries={entries} tes={tes} region={profile?.region} />

      {rows.length > 0 ? (
        <table className="ltab">
          <thead>
            <tr>
              <th scope="col">{t('ui.panel.item')}</th>
              <th scope="col" className="pn-basis">
                {t('ui.panel.basis')}
              </th>
              <th scope="col" className="r">
                €
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l, i) => {
              const basis = lineBasis(l, locale, units);
              return (
                <tr key={`${l.key}-${i}`} className={result.flaggedKeys.has(l.key) ? 'fl' : undefined}>
                  <td>
                    {label(l.labelKey, l.key)}
                    {basis && <span className="mono pn-basis-inline">{basis}</span>}
                  </td>
                  <td className="mono pn-basis">{basis}</td>
                  <td className="r mono">{fmtMoney(l.amount, locale)}</td>
                </tr>
              );
            })}
            <tr className="tot">
              <td>{t('ui.panel.dayTotal')}</td>
              <td className="mono pn-basis">{fmtHours(dayResult?.paidHours ?? 0, locale)} h</td>
              <td className="r mono">{fmtMoney(dayResult?.amount ?? 0, locale)}</td>
            </tr>
          </tbody>
        </table>
      ) : (
        <p className="pn-muted">{emptyText}</p>
      )}

      {uniqueWarnings.length > 0 && (
        <ul className="pn-warn">
          {uniqueWarnings.map((w) => (
            <li key={w.messageKey}>{t(w.messageKey)}</li>
          ))}
        </ul>
      )}

      {flagged && (
        <div className="pn-flagbox">
          <span>
            <b>{t('ui.panel.flagTitle')}</b> {t('ui.panel.flagText', { items: flaggedItems.join(', ') })}
          </span>
          <button type="button" className="btn pn-flagbtn" onClick={() => setPanelTab('check')}>
            {t('ui.panel.openCheck')}
          </button>
        </div>
      )}
    </div>
  );
}

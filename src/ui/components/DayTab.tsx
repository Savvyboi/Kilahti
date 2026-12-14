/**
 * Päivä tab: edit the focused day's entry (saved immediately), its 24 h
 * timeline and the day's pay rows.
 */
import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { AbsencePlanning, BreakPlacement, CalendarEntry, CalendarEntryType } from '../../engine/types';
import type { ShiftTemplate } from '../../db/database';
import { useAppStore } from '../../store/useAppStore';
import { fmtDate, fmtDayMonth, fmtHours, fmtMoney, parseDecimal } from '../lib/format';
import { addDays, isoToHhmm, isoWeekday, minutesFromDayStart, normalizeHhmm, shiftIsoRange } from '../lib/time';
import { removeEntry, saveDay, saveEntryNotes, saveEntryOptions, type DayDraft, type EntryOptions } from '../model/actions';
import { usePaneeli } from '../model/PaneeliContext';
import { holidayMap } from './CalendarModel';
import { DayTimeline } from './DayTimeline';
import { ShiftExtras } from './ShiftExtras';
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

/** Seeded templates keep their Finnish names in the database; show them in the UI language. */
const DEFAULT_TEMPLATE_IDS = new Set(['default-morning', 'default-evening', 'default-night']);
const DEFAULT_TEMPLATE_NAMES = new Set(['Aamuvuoro 07–15', 'Iltavuoro 14–22', 'Yövuoro 22–06']);
const hhmmShort = (hhmm: string) => (hhmm.endsWith(':00') ? hhmm.slice(0, 2) : hhmm);

const BREAK_PLACEMENTS: BreakPlacement[] = ['AUTO', 'START', 'MIDDLE', 'END', 'AT'];
const ABSENCE_PLANNING: AbsencePlanning[] = ['PLANNED', 'UNPLANNED'];

/** Break timing for a shift with an unpaid break; saved on change / blur. */
function BreakOptions({ entry, onSave }: { entry: CalendarEntry; onSave: (p: EntryOptions) => void }) {
  const { t } = useTranslation();
  const placement = entry.breakPlacement ?? 'AUTO';
  const [time, setTime] = useState(entry.breakStartTime ?? '');
  const [bad, setBad] = useState(false);
  const commitTime = () => {
    const v = normalizeHhmm(time);
    setBad(v === null);
    if (v === null) return;
    setTime(v);
    if (v !== entry.breakStartTime) onSave({ breakPlacement: 'AT', breakStartTime: v });
  };
  return (
    <div className="pn-grid3">
      <label className="fld">
        {t('ui.panel.breakPlacement.label')}
        <select
          className="inp"
          value={placement}
          onChange={(e) => {
            const p = e.target.value as BreakPlacement;
            if (p === 'AT') {
              const v = normalizeHhmm(time);
              if (v) onSave({ breakPlacement: 'AT', breakStartTime: v });
              else onSave({ breakPlacement: 'AT' });
            } else onSave({ breakPlacement: p === 'AUTO' ? undefined : p, breakStartTime: undefined });
          }}
        >
          {BREAK_PLACEMENTS.map((p) => (
            <option key={p} value={p}>
              {t(`ui.panel.breakPlacement.${p}`)}
            </option>
          ))}
        </select>
      </label>
      {placement === 'AT' && (
        <label className="fld">
          {t('ui.panel.breakStart')}
          <input
            className="inp"
            inputMode="text"
            autoComplete="off"
            value={time}
            aria-invalid={bad ? true : undefined}
            onChange={(e) => setTime(e.target.value)}
            onBlur={commitTime}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitTime();
              }
            }}
          />
          {bad && <span className="pn-err">{t('validation.invalidTime')}</span>}
        </label>
      )}
      <p className="pn-hint">{t('ui.panel.breakHint')}</p>
    </div>
  );
}

/** Notes on the day's primary entry; saved when the field loses focus. */
function NotesField({ entry }: { entry: CalendarEntry }) {
  const { t } = useTranslation();
  const [value, setValue] = useState(entry.notes ?? '');
  const [failed, setFailed] = useState(false);
  const commit = () => {
    setFailed(false);
    saveEntryNotes(entry, value).catch((err: unknown) => {
      console.error('[kilahti] saving notes failed', err);
      setFailed(true);
    });
  };
  return (
    <label className="fld">
      {t('ui.panel.notes')}
      <input
        className="inp"
        autoComplete="off"
        maxLength={500}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
      />
      {failed && (
        <span className="pn-err" role="alert">
          {t('ui.panel.saveFailed')}
        </span>
      )}
    </label>
  );
}

export function DayTab() {
  const { t, i18n } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const setSelectedDate = useAppStore((s) => s.setSelectedDate);
  const setPanelTab = useAppStore((s) => s.setPanelTab);
  const { focusDate: date, entries, templates, tes, profile, days, result } = usePaneeli();
  const label = makeLabelFn(t, i18n);

  const primary = primaryEntry(entries, date);
  const extras = entries.filter((e) => e.date === date && e.id !== primary?.id);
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

  const saveOptions = (patch: EntryOptions) => {
    if (!primary) return;
    setSaveError(false);
    saveEntryOptions(primary, patch).catch((err: unknown) => {
      console.error('[kilahti] saving entry options failed', err);
      setSaveError(true);
    });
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
          // Times can be typed with the number pad: 0730, 730 and 7 all work.
          placeholder={f === 'brk' ? undefined : '0730'}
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
  const holidayKey = holidayMap([date]).get(date);

  return (
    <div className="pn-stack">
      <div className="pn-row">
        <h2 className="pn-h2" aria-live="polite">
          {title}
          {holidayKey && <span className="pn-hol">{t(holidayKey)}</span>}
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
                    isoToHhmm(primary.endIso) === tpl.endTime &&
                    (primary.unpaidBreakMinutes ?? 0) === tpl.unpaidBreakMinutes;
                  return (
                    <button key={tpl.id} type="button" className="tplb" aria-pressed={pressed} onClick={() => pickTemplate(tpl)}>
                      <span className="lt" aria-hidden="true">
                        {tplLetter(tpl)}
                      </span>
                      <span className="pn-tpltxt">
                        <span className="pn-tplname">
                          {DEFAULT_TEMPLATE_IDS.has(tpl.id) && DEFAULT_TEMPLATE_NAMES.has(tpl.name)
                            ? t(`ui.panel.tplDefault.${tpl.id}`)
                            : tpl.name}
                        </span>
                        <span className="mono pn-tpltime">
                          {hhmmShort(tpl.startTime)}–{hhmmShort(tpl.endTime)}
                          {tpl.unpaidBreakMinutes > 0 && ` · −${tpl.unpaidBreakMinutes} min`}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="pn-grid3">
            {shiftInput('start', t('ui.panel.start'), 'numeric')}
            {shiftInput('end', t('ui.panel.end'), 'numeric')}
            {shiftInput('brk', t('ui.panel.brk'), 'numeric')}
          </div>
          {primary?.type === 'WORK_SHIFT' && (primary.unpaidBreakMinutes ?? 0) > 0 && (
            <BreakOptions key={primary.id} entry={primary} onSave={saveOptions} />
          )}
          {primary?.type === 'WORK_SHIFT' && (
            <ShiftExtras key={`${primary.id}:${primary.startIso}:${primary.endIso}`} entry={primary} onError={() => setSaveError(true)} />
          )}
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

      {primary && primary.type !== 'WORK_SHIFT' && profile && profile.workingTimeModel !== 'GENERAL' && (
        <label className="fld">
          {t('ui.panel.absencePlanning.label')}
          <select
            className="inp"
            value={primary.absencePlanning ?? (primary.type === 'SICK_LEAVE' ? 'UNPLANNED' : 'PLANNED')}
            onChange={(e) => saveOptions({ absencePlanning: e.target.value as AbsencePlanning })}
          >
            {ABSENCE_PLANNING.map((p) => (
              <option key={p} value={p}>
                {t(`ui.panel.absencePlanning.${p}`)}
              </option>
            ))}
          </select>
          <span className="pn-hint">{t('ui.panel.absencePlanningHint')}</span>
        </label>
      )}

      {curType === 'UNPAID_LEAVE' && profile?.employmentType === 'HOURLY' && (
        <p className="pn-hint">{t('ui.panel.unpaidHourlyHint')}</p>
      )}

      {primary && <NotesField key={primary.id} entry={primary} />}

      {extras.length > 0 && (
        <div className="pn-group" role="group" aria-labelledby="pn-day-extra">
          <span className="eyebrow" id="pn-day-extra">
            {t('ui.panel.extraEntries')}
          </span>
          <ul className="pn-extras">
            {extras.map((e) => {
              const what =
                e.type === 'WORK_SHIFT' && e.startIso && e.endIso
                  ? `${t('entryType.WORK_SHIFT')} ${isoToHhmm(e.startIso)}–${isoToHhmm(e.endIso)}`
                  : t(`entryType.${e.type}`);
              return (
                <li key={e.id} className="pn-row">
                  <span>
                    {what}
                    {e.notes ? ` · ${e.notes}` : ''}
                  </span>
                  <button
                    type="button"
                    className="pn-xbtn"
                    aria-label={t('ui.panel.removeEntry', { what })}
                    onClick={() =>
                      removeEntry(e.id).catch((err: unknown) => {
                        console.error('[kilahti] deleting entry failed', err);
                        setSaveError(true);
                      })
                    }
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="pn-hint">{t('ui.panel.extraEntriesHint')}</p>
        </div>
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

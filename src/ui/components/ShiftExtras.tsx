/**
 * Day tab extras for a work shift: planned (roster) vs actual times, and
 * tax-free travel allowances. Saved on blur / change.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { plannedVsActual } from '../../engine/plannedActual';
import type { CalendarEntry, EntryAllowances } from '../../engine/types';
import { useAppStore } from '../../store/useAppStore';
import { fmtHours, parseDecimal } from '../lib/format';
import { isoToHhmm, normalizeHhmm } from '../lib/time';
import { saveAllowances, savePlannedTimes } from '../model/actions';

function signedMinutes(m: number): string {
  return `${m > 0 ? '+' : m < 0 ? '−' : '±'}${Math.abs(m)} min`;
}

export function ShiftExtras({ entry, onError }: { entry: CalendarEntry; onError: () => void }) {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const hasPlanned = !!entry.plannedStartIso && !!entry.plannedEndIso;
  const [plannedOn, setPlannedOn] = useState(hasPlanned);
  const [ps, setPs] = useState(entry.plannedStartIso ? isoToHhmm(entry.plannedStartIso) : entry.startIso ? isoToHhmm(entry.startIso) : '');
  const [pe, setPe] = useState(entry.plannedEndIso ? isoToHhmm(entry.plannedEndIso) : entry.endIso ? isoToHhmm(entry.endIso) : '');
  const [plannedBad, setPlannedBad] = useState(false);
  const a = entry.allowances ?? {};
  const [km, setKm] = useState(a.km !== undefined ? fmtHours(a.km, locale) : '');
  const [kmBad, setKmBad] = useState(false);
  const diff = plannedVsActual(entry);

  const commitPlanned = () => {
    const s = normalizeHhmm(ps);
    const e = normalizeHhmm(pe);
    setPlannedBad(!s || !e || s === e);
    if (!s || !e || s === e) return;
    setPs(s);
    setPe(e);
    if (entry.plannedStartIso && isoToHhmm(entry.plannedStartIso) === s && entry.plannedEndIso && isoToHhmm(entry.plannedEndIso) === e) return;
    savePlannedTimes(entry, { start: s, end: e }).catch(onError);
  };
  const togglePlanned = (on: boolean) => {
    setPlannedOn(on);
    if (on) commitPlanned();
    else if (hasPlanned) savePlannedTimes(entry, null).catch(onError);
  };
  const saveA = (patch: EntryAllowances) => saveAllowances(entry, { ...a, ...patch }).catch(onError);
  const commitKm = () => {
    const v = km.trim() === '' ? 0 : parseDecimal(km);
    setKmBad(v === null || v < 0 || v > 5000);
    if (v === null || v < 0 || v > 5000) return;
    if ((a.km ?? 0) !== v) void saveA({ km: v || undefined });
  };

  return (
    <details className="profile-details" open={hasPlanned || !!entry.allowances}>
      <summary>{t('ui.panel.extras')}</summary>
      <div className="pn-stack">
        <label className="profile-check">
          <input type="checkbox" checked={plannedOn} onChange={(e) => togglePlanned(e.target.checked)} />
          {t('ui.panel.plannedToggle')}
        </label>
        {plannedOn && (
          <div className="pn-grid3">
            <label className="fld">
              {t('ui.panel.plannedStart')}
              <input className="inp" value={ps} aria-invalid={plannedBad || undefined} onChange={(e) => setPs(e.target.value)} onBlur={commitPlanned} />
            </label>
            <label className="fld">
              {t('ui.panel.plannedEnd')}
              <input className="inp" value={pe} aria-invalid={plannedBad || undefined} onChange={(e) => setPe(e.target.value)} onBlur={commitPlanned} />
            </label>
            {diff && (
              <p className="pn-hint" role="status">
                {t('ui.panel.plannedDiff', { start: signedMinutes(diff.startDeltaMinutes), end: signedMinutes(diff.endDeltaMinutes), extra: signedMinutes(diff.extraMinutes) })}
              </p>
            )}
          </div>
        )}
        {plannedOn && <p className="pn-hint">{t('ui.panel.plannedHint')}</p>}

        <span className="eyebrow">{t('ui.panel.allowances')}</span>
        <div className="pn-grid3">
          <label className="fld">
            {t('ui.panel.km')}
            <input className="inp" inputMode="decimal" value={km} aria-invalid={kmBad || undefined} onChange={(e) => setKm(e.target.value)} onBlur={commitKm} />
          </label>
          <label className="fld">
            {t('ui.panel.perDiem')}
            <select className="inp" value={a.perDiem ?? ''} onChange={(e) => void saveA({ perDiem: (e.target.value || undefined) as EntryAllowances['perDiem'] })}>
              <option value="">–</option>
              <option value="PARTIAL">{t('ui.panel.perDiemPartial')}</option>
              <option value="FULL">{t('ui.panel.perDiemFull')}</option>
            </select>
          </label>
          <label className="fld">
            {t('ui.panel.meals')}
            <select className="inp" value={a.meals ?? 0} disabled={!!a.perDiem} onChange={(e) => void saveA({ meals: Number(e.target.value) || undefined })}>
              <option value={0}>0</option>
              <option value={1}>1</option>
              <option value={2}>2</option>
            </select>
          </label>
        </div>
        <p className="pn-hint">{t('ui.panel.allowancesHint')}</p>
      </div>
    </details>
  );
}

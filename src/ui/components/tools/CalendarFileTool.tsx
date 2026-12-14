/**
 * Calendar files: import shifts from a roster system's .ics export, and export
 * the shift schedule (no pay data) for a family calendar or shift daycare.
 * Everything happens in the browser.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getDb } from '../../../db/database';
import { useAppStore } from '../../../store/useAppStore';
import { fmtDate } from '../../lib/format';
import { escapeHtml, printHtml } from '../../lib/print';
import { exportShiftsIcs, parseIcs, type IcsParseResult } from '../../lib/ics';
import { addDays, isoToHhmm } from '../../lib/time';
import { addShifts, type BulkResult } from '../../model/actions';
import { usePaneeli } from '../../model/PaneeliContext';

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


export function CalendarFileTool() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const { focusDate } = usePaneeli();
  const [parsed, setParsed] = useState<{ name: string; r: IcsParseResult } | null>(null);
  const [replace, setReplace] = useState(false);
  const [importStatus, setImportStatus] = useState<{ ok: true; r: BulkResult } | { ok: false; key: string } | null>(null);

  const month = focusDate.slice(0, 7);
  const [from, setFrom] = useState(`${month}-01`);
  const [to, setTo] = useState(() => addDays(`${month}-01`, 41));
  const [buffer, setBuffer] = useState('30');
  const [exportErr, setExportErr] = useState(false);

  const onFile = async (file: File | undefined) => {
    setImportStatus(null);
    if (!file) return;
    try {
      const r = parseIcs(await file.text());
      setParsed({ name: file.name, r });
      if (r.shifts.length === 0) setImportStatus({ ok: false, key: 'ui.tools.icsEmpty' });
    } catch {
      setParsed(null);
      setImportStatus({ ok: false, key: 'ui.tools.icsInvalid' });
    }
  };

  const doImport = async () => {
    if (!parsed) return;
    try {
      const r = await addShifts(
        parsed.r.shifts.map((s) => ({ date: s.date, startIso: s.startIso, endIso: s.endIso, ...(s.summary ? { notes: s.summary } : {}) })),
        replace,
      );
      setImportStatus({ ok: true, r });
      setParsed(null);
    } catch {
      setImportStatus({ ok: false, key: 'ui.panel.saveFailed' });
    }
  };

  const loadRange = async () => {
    const bufferMinutes = /^\d{1,3}$/.test(buffer.trim()) ? Number(buffer.trim()) : null;
    if (bufferMinutes === null || !(from <= to)) {
      setExportErr(true);
      return null;
    }
    setExportErr(false);
    const rows = await getDb().entries.where('date').between(from, to, true, true).toArray();
    return { rows: rows.filter((e) => e.type === 'WORK_SHIFT' && e.startIso && e.endIso), bufferMinutes };
  };

  const exportIcs = async () => {
    const data = await loadRange();
    if (!data) return;
    const ics = exportShiftsIcs(data.rows, { title: t('ui.tools.icsEventTitle'), bufferMinutes: data.bufferMinutes });
    download(`kilahti-vuorot-${from}-${to}.ics`, ics, 'text/calendar');
  };

  const printTable = async () => {
    const data = await loadRange();
    if (!data) return;
    const shifts = data.rows.sort((a, b) => a.startIso!.localeCompare(b.startIso!));
    const minus = (iso: string, m: number) => new Date(Date.parse(iso) + m * 60000).toISOString();
    const rows = shifts
      .map((e) => {
        const leave = isoToHhmm(minus(e.startIso!, -data.bufferMinutes));
        const back = isoToHhmm(minus(e.endIso!, data.bufferMinutes));
        return `<tr><td>${escapeHtml(fmtDate(e.date, locale))}</td><td>${escapeHtml(t(`weekday.${((new Date(`${e.date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1}`))}</td><td>${isoToHhmm(e.startIso!)}–${isoToHhmm(e.endIso!)}</td><td>${leave}–${back}</td></tr>`;
      })
      .join('');
    printHtml(
      t('ui.tools.printTitle'),
      `<h1>${escapeHtml(t('ui.tools.printTitle'))}</h1><p>${escapeHtml(fmtDate(from, locale))} – ${escapeHtml(fmtDate(to, locale))}. ${escapeHtml(t('ui.tools.printBuffer', { minutes: data.bufferMinutes }))}</p>` +
        `<table><thead><tr><th>${escapeHtml(t('ui.tools.colDate'))}</th><th>${escapeHtml(t('ui.tools.colDay'))}</th><th>${escapeHtml(t('ui.tools.colShift'))}</th><th>${escapeHtml(t('ui.tools.colCare'))}</th></tr></thead><tbody>${rows}</tbody></table>`,
      locale,
      'table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:6px 8px;text-align:left}',
    );
  };

  return (
    <>
      <section className="tools-sec">
        <h3 className="eyebrow">{t('ui.tools.icsImportTitle')}</h3>
        <p className="tools-note">{t('ui.tools.icsImportHint')}</p>
        <label className="fld">
          {t('ui.tools.icsFile')}
          <input className="inp" type="file" accept=".ics,text/calendar" onChange={(e) => void onFile(e.target.files?.[0])} />
        </label>
        {parsed && parsed.r.shifts.length > 0 && (
          <>
            <p className="tools-note" role="status">
              {t('ui.tools.icsFound', {
                count: parsed.r.shifts.length,
                skipped: parsed.r.skipped,
                from: fmtDate(parsed.r.shifts[0].date, locale),
                to: fmtDate(parsed.r.shifts[parsed.r.shifts.length - 1].date, locale),
              })}
            </p>
            <label className="profile-check">
              <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              {t('ui.tools.replaceExisting')}
            </label>
            <div className="tools-actions">
              <button type="button" className="btn btn-ink" onClick={() => void doImport()}>
                {t('ui.tools.icsImport', { count: parsed.r.shifts.length })}
              </button>
            </div>
          </>
        )}
        {importStatus?.ok === true && (
          <p className="tools-ok" role="status">
            {t('ui.tools.bulkDone', { added: importStatus.r.added, replaced: importStatus.r.replaced, skipped: importStatus.r.skipped })}
          </p>
        )}
        {importStatus?.ok === false && (
          <p className="tools-err" role="alert">
            {t(importStatus.key)}
          </p>
        )}
      </section>

      <section className="tools-sec">
        <h3 className="eyebrow">{t('ui.tools.exportTitle')}</h3>
        <p className="tools-note">{t('ui.tools.exportHint')}</p>
        <div className="tools-row">
          <label className="fld">
            {t('ui.tools.from')}
            <input className="inp" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="fld">
            {t('ui.tools.to')}
            <input className="inp" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label className="fld">
            {t('ui.tools.buffer')}
            <input className="inp" inputMode="numeric" value={buffer} aria-invalid={exportErr || undefined} onChange={(e) => setBuffer(e.target.value)} />
          </label>
        </div>
        {exportErr && (
          <p className="tools-err" role="alert">
            {t('ui.tools.exportInvalid')}
          </p>
        )}
        <div className="tools-actions">
          <button type="button" className="btn btn-ink" onClick={() => void exportIcs()}>
            {t('ui.tools.exportIcs')}
          </button>
          <button type="button" className="btn" onClick={() => void printTable()}>
            {t('ui.tools.exportPrint')}
          </button>
        </div>
      </section>
    </>
  );
}

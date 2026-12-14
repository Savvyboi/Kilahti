/**
 * Shift presets (vuoropohjat) and the rotation brush: one-tap templates and a
 * 1–3 week pattern repeated over a date range.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteShiftTemplate, saveShiftTemplate, type ShiftTemplate } from '../../../db/database';
import { normalizeHhmm, addDays } from '../../lib/time';
import { expandRotation, type RotationDay } from '../../lib/rotation';
import { addShifts, templateShift, type BulkResult } from '../../model/actions';
import { usePaneeli } from '../../model/PaneeliContext';
import { mondayOf } from '../../../engine/compliance';

function TemplateRow({ tpl }: { tpl: ShiftTemplate }) {
  const { t } = useTranslation();
  const [name, setName] = useState(tpl.name);
  const [start, setStart] = useState(tpl.startTime);
  const [end, setEnd] = useState(tpl.endTime);
  const [brk, setBrk] = useState(String(tpl.unpaidBreakMinutes));
  const [bad, setBad] = useState(false);
  const commit = () => {
    const s = normalizeHhmm(start);
    const e = normalizeHhmm(end);
    const b = /^\d{1,3}$/.test(brk.trim()) ? Number(brk.trim()) : null;
    if (!s || !e || b === null || name.trim() === '') {
      setBad(true);
      return;
    }
    setBad(false);
    setStart(s);
    setEnd(e);
    if (s === tpl.startTime && e === tpl.endTime && b === tpl.unpaidBreakMinutes && name.trim() === tpl.name) return;
    void saveShiftTemplate({ ...tpl, name: name.trim(), startTime: s, endTime: e, unpaidBreakMinutes: b }).catch(() => setBad(true));
  };
  return (
    <tr>
      <td>
        <input className="inp" aria-label={t('ui.tools.tplName')} value={name} onChange={(e) => setName(e.target.value)} onBlur={commit} />
      </td>
      <td>
        <input className="inp" aria-label={t('ui.panel.start')} value={start} onChange={(e) => setStart(e.target.value)} onBlur={commit} />
      </td>
      <td>
        <input className="inp" aria-label={t('ui.panel.end')} value={end} onChange={(e) => setEnd(e.target.value)} onBlur={commit} />
      </td>
      <td>
        <input className="inp" inputMode="numeric" aria-label={t('ui.panel.brk')} aria-invalid={bad || undefined} value={brk} onChange={(e) => setBrk(e.target.value)} onBlur={commit} />
      </td>
      <td>
        <button type="button" className="pn-xbtn" aria-label={t('ui.tools.tplDelete', { name: tpl.name })} onClick={() => void deleteShiftTemplate(tpl.id)}>
          ×
        </button>
      </td>
    </tr>
  );
}

export function TemplatesTool() {
  const { t } = useTranslation();
  const { templates, focusDate } = usePaneeli();
  const [length, setLength] = useState<7 | 14 | 21>(14);
  const [pattern, setPattern] = useState<RotationDay[]>(() => Array(21).fill(null));
  const [start, setStart] = useState(() => mondayOf(focusDate));
  const [until, setUntil] = useState(() => addDays(mondayOf(focusDate), 27));
  const [replace, setReplace] = useState(false);
  const [status, setStatus] = useState<{ ok: true; r: BulkResult } | { ok: false } | null>(null);

  const addTemplate = () =>
    void saveShiftTemplate({ name: t('ui.tools.tplNew'), startTime: '08:00', endTime: '16:00', unpaidBreakMinutes: 30 });

  const cells = pattern.slice(0, length);
  const drafts = /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(until) ? expandRotation(start, until, cells, templates) : [];
  const apply = async () => {
    try {
      const r = await addShifts(drafts.map((d) => templateShift(d.date, d.template)), replace);
      setStatus({ ok: true, r });
    } catch {
      setStatus({ ok: false });
    }
  };
  const weekday = (i: number) => t(`weekday.${((new Date(`${start}T00:00:00Z`).getUTCDay() + 6 + i) % 7) + 1}`).slice(0, 2);

  return (
    <>
      <section className="tools-sec">
        <h3 className="eyebrow">{t('ui.tools.templatesTitle')}</h3>
        <p className="tools-note">{t('ui.tools.templatesHint')}</p>
        <table className="tools-table">
          <thead>
            <tr>
              <th>{t('ui.tools.tplName')}</th>
              <th>{t('ui.panel.start')}</th>
              <th>{t('ui.panel.end')}</th>
              <th>{t('ui.panel.brk')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {templates.map((tpl) => (
              <TemplateRow key={`${tpl.id}:${tpl.startTime}:${tpl.endTime}:${tpl.unpaidBreakMinutes}`} tpl={tpl} />
            ))}
          </tbody>
        </table>
        <div className="tools-actions">
          <button type="button" className="btn" onClick={addTemplate}>
            {t('ui.tools.tplAdd')}
          </button>
        </div>
      </section>

      <section className="tools-sec">
        <h3 className="eyebrow">{t('ui.tools.rotationTitle')}</h3>
        <p className="tools-note">{t('ui.tools.rotationHint')}</p>
        <div className="tools-row">
          <label className="fld">
            {t('ui.tools.rotationLength')}
            <select className="inp" value={length} onChange={(e) => setLength(Number(e.target.value) as 7 | 14 | 21)}>
              {[7, 14, 21].map((n) => (
                <option key={n} value={n}>
                  {t('ui.tools.weeks', { count: n / 7 })}
                </option>
              ))}
            </select>
          </label>
          <label className="fld">
            {t('ui.tools.rotationStart')}
            <input className="inp" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="fld">
            {t('ui.tools.rotationUntil')}
            <input className="inp" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
          </label>
        </div>
        <div className="tools-pattern">
          {cells.map((v, i) => (
            <label key={i}>
              <span>
                {weekday(i)} {Math.floor(i / 7) + 1}
              </span>
              <select
                className="inp"
                value={v ?? ''}
                onChange={(e) => setPattern((p) => p.map((x, j) => (j === i ? e.target.value || null : x)))}
              >
                <option value="">{t('ui.tools.off')}</option>
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <label className="profile-check">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
          {t('ui.tools.replaceExisting')}
        </label>
        <div className="tools-actions">
          <button type="button" className="btn btn-ink" disabled={drafts.length === 0} onClick={() => void apply()}>
            {t('ui.tools.rotationApply', { count: drafts.length })}
          </button>
        </div>
        {status?.ok === true && (
          <p className="tools-ok" role="status">
            {t('ui.tools.bulkDone', { added: status.r.added, replaced: status.r.replaced, skipped: status.r.skipped })}
          </p>
        )}
        {status?.ok === false && (
          <p className="tools-err" role="alert">
            {t('ui.panel.saveFailed')}
          </p>
        )}
      </section>
    </>
  );
}

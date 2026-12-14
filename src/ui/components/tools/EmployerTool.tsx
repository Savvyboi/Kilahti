/**
 * Employer mode (työnantajanäkymä): the people on the payroll, the pay run of
 * the current pay period with employer side costs, a Tulorekisteri CSV, the
 * temporary-employer limit and a what-if cost of one extra shift.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteProfile, getDb, getSetting, listPeople, setSetting } from '../../../db/database';
import { temporaryEmployerStatus, type EmployerSettings } from '../../../engine/employerCost';
import { getTes } from '../../../engine/tes/registry';
import { payrollSummaryCsv } from '../../../engine/tulorekisteri';
import type { CalendarEntry, UserProfile } from '../../../engine/types';
import { useAppStore } from '../../../store/useAppStore';
import { fmtMoney, fmtRange } from '../../lib/format';
import { escapeHtml, printHtml } from '../../lib/print';
import { addDays, normalizeHhmm, shiftIsoRange } from '../../lib/time';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { addPersonProfile, setActiveProfile, updateProfile } from '../../model/actions';
import { marginalShiftCost, personPayroll, type PayrollRow } from '../../model/compute';
import { usePaneeli } from '../../model/PaneeliContext';
import { NumField } from './shared';

const EMPTY_PROFILES: UserProfile[] = [];
const EMPTY: CalendarEntry[] = [];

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

function isEmployerSettings(v: unknown): v is EmployerSettings {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Months back from `date` (same day of month, clamped). */
function monthsBack(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const idx = y * 12 + (m - 1) - n;
  const yy = Math.floor(idx / 12);
  const mm = (idx % 12) + 1;
  const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  return `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

export function EmployerTool() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const setActiveProfileId = useAppStore((s) => s.setActiveProfileId);
  const { profile: active, period, paymentDate, jaksoAnchor } = usePaneeli();
  const profiles = useLiveQuery(() => listPeople(), [], EMPTY_PROFILES);
  const rawSettings = useLiveQuery(() => getSetting('employer'), [], undefined as unknown);
  const settings: EmployerSettings = isEmployerSettings(rawSettings) ? rawSettings : {};
  const sixStart = addDays(monthsBack(period.end, 6), 1);
  const loadStart = addDays(sixStart < period.start ? sixStart : period.start, -90);
  const all = useLiveQuery(() => getDb().entries.where('date').between(loadStart, period.end, true, true).toArray(), [loadStart, period.end], EMPTY);
  const [newName, setNewName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [whatIf, setWhatIf] = useState({ date: period.start, start: '16:00', end: '22:00' });

  const byPerson = useMemo(() => {
    const m = new Map<string, CalendarEntry[]>();
    for (const e of all) {
      const id = e.profileId ?? active?.id ?? '';
      m.set(id, [...(m.get(id) ?? []), e]);
    }
    return m;
  }, [all, active?.id]);

  const anchorOf = (p: UserProfile) => p.jaksoStartDate ?? jaksoAnchor;
  const rows: PayrollRow[] = useMemo(
    () => profiles.map((p) => personPayroll(p, getTes(p.tesId), byPerson.get(p.id) ?? EMPTY, period, paymentDate, anchorOf(p), settings)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profiles, byPerson, period, paymentDate, jaksoAnchor, rawSettings],
  );
  const payroll6m = useMemo(
    () =>
      profiles.reduce((sum, p) => {
        const r = personPayroll(p, getTes(p.tesId), byPerson.get(p.id) ?? EMPTY, { start: sixStart, end: period.end }, paymentDate, anchorOf(p), settings);
        return sum + (r.payslip?.grossPay ?? 0);
      }, 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profiles, byPerson, sixStart, period.end, paymentDate, jaksoAnchor, rawSettings],
  );

  const nameOf = (p: UserProfile, i: number) => p.displayName || t('ui.tools.empPerson', { n: i + 1 });
  const saveSettings = (patch: Partial<EmployerSettings>) => {
    const next: Record<string, unknown> = { ...settings, ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    void setSetting('employer', next);
  };
  const pct = (f: number | undefined) => (f === undefined ? undefined : Math.round(f * 10000) / 100);
  const frac = (v: number | undefined) => (v === undefined ? undefined : v / 100);

  const switchTo = (id: string) => {
    void setActiveProfile(id).then(() => setActiveProfileId(id));
  };
  const add = async () => {
    const p = await addPersonProfile(newName, active);
    setNewName('');
    switchTo(p.id);
  };
  const remove = async (id: string) => {
    setConfirmDelete(null);
    await deleteProfile(id);
  };

  const totals = rows.reduce((s, r) => ({ gross: s.gross + (r.cost?.gross ?? 0), side: s.side + (r.cost?.sideCosts ?? 0), total: s.total + (r.cost?.total ?? 0) }), { gross: 0, side: 0, total: 0 });
  const temp = temporaryEmployerStatus(payroll6m, Number(paymentDate.slice(0, 4)));

  const csv = () =>
    payrollSummaryCsv(
      rows.filter((r) => r.payslip).map((r) => ({ name: nameOf(r.profile, profiles.indexOf(r.profile)), periodStart: period.start, periodEnd: period.end, paymentDate, payslip: r.payslip! })),
    );
  const print = () => {
    const body = rows
      .map((r, i) => {
        const lines = (r.cost?.lines ?? []).map((l) => `<tr><td>${escapeHtml(t(`ui.tools.empLine.${l.key}`))}</td><td class="r">${fmtMoney(l.amount, locale)}</td></tr>`).join('');
        return `<h2>${escapeHtml(nameOf(r.profile, i))}</h2><table><tr><td>${escapeHtml(t('ui.tools.empGross'))}</td><td class="r">${fmtMoney(r.cost?.gross ?? 0, locale)}</td></tr>${lines}<tr><th>${escapeHtml(t('ui.tools.empTotal'))}</th><th class="r">${fmtMoney(r.cost?.total ?? 0, locale)}</th></tr></table>`;
      })
      .join('');
    printHtml(
      t('ui.tools.empRunTitle'),
      `<h1>${escapeHtml(t('ui.tools.empRunTitle'))} ${escapeHtml(fmtRange(period.start, period.end, locale))}</h1>${body}<p>${escapeHtml(t('ui.tools.empGrandTotal'))}: ${fmtMoney(totals.total, locale)} €</p>`,
      locale,
      'table{border-collapse:collapse;width:100%;margin-bottom:16px}td,th{border-bottom:1px solid #999;padding:4px 6px;text-align:left}.r{text-align:right}',
    );
  };

  const wiStart = normalizeHhmm(whatIf.start);
  const wiEnd = normalizeHhmm(whatIf.end);
  const wiValid = Boolean(wiStart && wiEnd && wiStart !== wiEnd && whatIf.date >= period.start && whatIf.date <= period.end);
  const whatIfRows = wiValid
    ? profiles.map((p, i) => {
        const { startIso, endIso } = shiftIsoRange(whatIf.date, wiStart!, wiEnd!);
        const shift: CalendarEntry = { id: 'what-if', profileId: p.id, date: whatIf.date, type: 'WORK_SHIFT', startIso, endIso };
        return { name: nameOf(p, i), r: marginalShiftCost(p, getTes(p.tesId), byPerson.get(p.id) ?? EMPTY, shift, period, paymentDate, anchorOf(p), settings) };
      })
    : [];
  const costs = whatIfRows.flatMap((x) => (x.r ? [x.r.extraCost] : []));
  // Mark the cheapest only when the people differ.
  const cheapest = costs.length > 1 && new Set(costs).size > 1 ? Math.min(...costs) : null;

  return (
    <>
      <section className="tools-sec">
        <h3 className="eyebrow">{t('ui.tools.empPeople')}</h3>
        <p className="tools-note">{t('ui.tools.empPeopleHint')}</p>
        <table className="tools-table">
          <tbody>
            {profiles.map((p, i) => (
              <tr key={p.id}>
                <td>
                  <input
                    className="inp profile-sans"
                    aria-label={t('ui.tools.empName')}
                    defaultValue={p.displayName ?? ''}
                    placeholder={nameOf(p, i)}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v !== (p.displayName ?? '')) void updateProfile(p, { displayName: v || undefined });
                    }}
                  />
                </td>
                <td className="r">
                  {p.id === active?.id ? (
                    <span className="tools-mark">{t('ui.tools.empActive')}</span>
                  ) : (
                    <button type="button" className="btn btn-quiet" onClick={() => switchTo(p.id)}>
                      {t('ui.tools.empOpen')}
                    </button>
                  )}
                </td>
                <td className="r">
                  {p.id !== active?.id &&
                    (confirmDelete === p.id ? (
                      <button type="button" className="btn" onClick={() => void remove(p.id)}>
                        {t('ui.tools.empDeleteConfirm')}
                      </button>
                    ) : (
                      <button type="button" className="btn btn-quiet" onClick={() => setConfirmDelete(p.id)}>
                        {t('ui.tools.tesDelete')}
                      </button>
                    ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="tools-row">
          <label className="fld">
            {t('ui.tools.empName')}
            <input className="inp profile-sans" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </label>
          <button type="button" className="btn" onClick={() => void add()}>
            {t('ui.tools.empAdd')}
          </button>
        </div>
      </section>

      <section className="tools-sec">
        <h3 className="eyebrow">
          {t('ui.tools.empRunTitle')} {fmtRange(period.start, period.end, locale)}
        </h3>
        <div className="pn-chk-scroll">
          <table className="tools-table">
            <thead>
              <tr>
                <th>{t('ui.tools.empName')}</th>
                <th className="r">{t('ui.tools.empGross')}</th>
                <th className="r">{t('ui.tools.empSide')}</th>
                <th className="r">{t('ui.tools.empTotal')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.profile.id}>
                  <td>{nameOf(r.profile, i)}</td>
                  <td className="r mono">{r.cost ? fmtMoney(r.cost.gross, locale) : '—'}</td>
                  <td className="r mono">{r.cost ? fmtMoney(r.cost.sideCosts, locale) : '—'}</td>
                  <td className="r mono">{r.cost ? fmtMoney(r.cost.total, locale) : '—'}</td>
                </tr>
              ))}
              <tr className="pn-sub-tot">
                <td>{t('ui.tools.empGrandTotal')}</td>
                <td className="r mono">{fmtMoney(totals.gross, locale)}</td>
                <td className="r mono">{fmtMoney(totals.side, locale)}</td>
                <td className="r mono">{fmtMoney(totals.total, locale)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {rows[0]?.cost && (
          <p className="tools-note">
            {rows[0].cost.lines.map((l) => `${t(`ui.tools.empLine.${l.key}`)} ${fmtMoney(l.rate * 100, locale)} %`).join(' · ')}
          </p>
        )}
        <div className="tools-actions">
          <button type="button" className="btn" onClick={() => download(`kilahti-palkka-ajo-${period.start}.csv`, `﻿${csv()}`, 'text/csv')}>
            {t('ui.tools.empCsv')}
          </button>
          <button type="button" className="btn" onClick={print}>
            {t('ui.tools.exportPrint')}
          </button>
        </div>
        <p className="tools-note">{t('ui.tools.empCsvHint')}</p>
      </section>

      <section className="tools-sec">
        <h3 className="eyebrow">{t('ui.tools.empSettings')}</h3>
        <label className="profile-check">
          <input type="checkbox" checked={settings.temporaryEmployer ?? false} onChange={(e) => saveSettings({ temporaryEmployer: e.target.checked || undefined })} />
          {t('ui.tools.empTemporary')}
        </label>
        <p className={temp.over || temp.near ? 'tools-err' : 'tools-note'}>
          {t(temp.over ? 'ui.tools.empTempOver' : temp.near ? 'ui.tools.empTempNear' : 'ui.tools.empTempOk', {
            payroll: fmtMoney(payroll6m, locale),
            limit: fmtMoney(temp.limit, locale),
          })}
        </p>
        <div className="tools-row">
          <NumField label={t('ui.tools.empTyel')} value={pct(settings.tyelRate)} min={0} onCommit={(v) => saveSettings({ tyelRate: frac(v) })} />
          <NumField label={t('ui.tools.empAccident')} value={pct(settings.accidentRate)} min={0} onCommit={(v) => saveSettings({ accidentRate: frac(v) })} />
          <NumField label={t('ui.tools.empReserve')} value={pct(settings.holidayReserveRate)} min={0} onCommit={(v) => saveSettings({ holidayReserveRate: frac(v) })} />
        </div>
        <p className="tools-note">{t('ui.tools.empRatesNote')}</p>
      </section>

      <section className="tools-sec">
        <h3 className="eyebrow">{t('ui.tools.empWhatIf')}</h3>
        <p className="tools-note">{t('ui.tools.empWhatIfHint')}</p>
        <div className="tools-row">
          <label className="fld">
            {t('ui.tools.colDate')}
            <input className="inp" type="date" min={period.start} max={period.end} value={whatIf.date} onChange={(e) => setWhatIf((w) => ({ ...w, date: e.target.value }))} />
          </label>
          <label className="fld">
            {t('ui.panel.start')}
            <input className="inp" value={whatIf.start} onChange={(e) => setWhatIf((w) => ({ ...w, start: e.target.value }))} />
          </label>
          <label className="fld">
            {t('ui.panel.end')}
            <input className="inp" value={whatIf.end} onChange={(e) => setWhatIf((w) => ({ ...w, end: e.target.value }))} />
          </label>
        </div>
        {!wiValid && <p className="tools-err">{t('ui.tools.empWhatIfInvalid')}</p>}
        {whatIfRows.length > 0 && (
          <table className="tools-table">
            <thead>
              <tr>
                <th>{t('ui.tools.empName')}</th>
                <th className="r">{t('ui.tools.empExtraGross')}</th>
                <th className="r">{t('ui.tools.empExtraCost')}</th>
              </tr>
            </thead>
            <tbody>
              {whatIfRows.map((x) => (
                <tr key={x.name}>
                  <td>
                    {x.name}
                    {x.r && x.r.extraCost === cheapest ? <span className="tools-mark"> ✓ {t('ui.tools.empCheapest')}</span> : null}
                  </td>
                  <td className="r mono">{x.r ? fmtMoney(x.r.extraGross, locale) : '—'}</td>
                  <td className="r mono">{x.r ? fmtMoney(x.r.extraCost, locale) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

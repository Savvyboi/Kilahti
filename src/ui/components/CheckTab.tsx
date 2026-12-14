/**
 * Tarkistus tab: compare the calculated payslip with the employer's, and
 * compose a request for correction.
 */
import { useEffect, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { EmployerPayslipLine } from '../../engine/types';
import {
  computeTotalDifference,
  DEFAULT_TOLERANCE_EUR,
  generateDisputeMessage,
  generateDossier,
  isDeductionKey,
  type DisputeLocale,
} from '../../engine/verification';
import { useAppStore } from '../../store/useAppStore';
import { fmtMoney, fmtMoneySigned, parseDecimal } from '../lib/format';
import { printText } from '../lib/print';
import { saveEmployerLines } from '../model/actions';
import { isFlaggedRow } from '../model/compute';
import { usePaneeli } from '../model/PaneeliContext';
import { makeLabelFn } from './PanelLabels';
import { checkRows, employerAmounts, employerGross, nextCustomKey, upsertEmployerLine, type CheckRow } from './PanelModel';
import { PeriodNav } from './PeriodNav';

const EMPTY_LINES: EmployerPayslipLine[] = [];

/**
 * Keyed by the pay period, so drafts, errors and an edited message never carry
 * over from one period to the next.
 */
export function CheckTab() {
  const { period } = usePaneeli();
  return (
    <div className="pn-stack">
      <PeriodNav />
      <CheckTabBody key={`${period.start}:${period.end}`} />
    </div>
  );
}

/** Deductions read as negative numbers, as on a payslip; they are stored positive. */
const shown = (key: string, amount: number) => (isDeductionKey(key) && amount !== 0 ? -amount : amount);

function CheckTabBody() {
  const { t, i18n } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const { profile, tes, period, payPeriodRecord, result, days, paymentDate } = usePaneeli();
  const label = makeLabelFn(t, i18n);
  const employerLines = payPeriodRecord?.employerPayslip ?? EMPTY_LINES;
  const payslip = result.payslip;
  const verification = result.verification;

  // ---- employer amount drafts -----------------------------------------------
  const savedSig = `${period.start}|${JSON.stringify(employerLines)}`;
  const savedText = (lines: EmployerPayslipLine[]) => {
    const out: Record<string, string> = {};
    for (const [k, v] of employerAmounts(lines)) out[k] = fmtMoney(shown(k, v), locale).replace(/\s/g, '');
    return out;
  };
  const [drafts, setDrafts] = useState<{ sig: string; text: Record<string, string>; dirty: Set<string>; errors: Set<string> }>(
    () => ({ sig: savedSig, text: savedText(employerLines), dirty: new Set(), errors: new Set() }),
  );
  if (drafts.sig !== savedSig) {
    const fresh = savedText(employerLines);
    for (const k of drafts.dirty) fresh[k] = drafts.text[k] ?? '';
    setDrafts({ sig: savedSig, text: fresh, dirty: drafts.dirty, errors: drafts.errors });
  }
  const [saveError, setSaveError] = useState(false);

  const persist = (lines: EmployerPayslipLine[]) => {
    if (!profile) return;
    setSaveError(false);
    saveEmployerLines(profile.id, period, lines).catch((err: unknown) => {
      console.error('[kilahti] saving employer lines failed', err);
      setSaveError(true);
    });
  };

  const commit = (key: string) => {
    const raw = drafts.text[key] ?? '';
    const parsed = parseDecimal(raw);
    // A deduction copied with its minus sign ("-146,00") is the same as "146,00".
    const amount = parsed !== null && isDeductionKey(key) ? Math.abs(parsed) : parsed;
    const dirty = new Set(drafts.dirty);
    dirty.delete(key);
    const errors = new Set(drafts.errors);
    if (raw.trim() !== '' && amount === null) {
      errors.add(key);
      setDrafts((d) => ({ ...d, errors }));
      return;
    }
    errors.delete(key);
    setDrafts((d) => ({ ...d, dirty, errors }));
    const current = employerAmounts(employerLines).get(key) ?? null;
    if (current === amount) return;
    persist(upsertEmployerLine(employerLines, key, amount));
  };

  const onEnter = (key: string) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit(key);
    }
  };

  // ---- employer-only line ---------------------------------------------------
  const [custom, setCustom] = useState({ label: '', amount: '', error: false });
  const addCustom = () => {
    const amount = parseDecimal(custom.amount);
    if (amount === null) {
      setCustom((c) => ({ ...c, error: true }));
      return;
    }
    const lbl = custom.label.trim() || t('ui.panel.customDefault');
    persist([...employerLines, { key: nextCustomKey(employerLines), label: lbl, amount }]);
    setCustom({ label: '', amount: '', error: false });
  };

  // ---- message composer -----------------------------------------------------
  // Follows the app language until the user picks a message language.
  const [msgLangPick, setMsgLang] = useState<DisputeLocale | null>(null);
  const msgLang: DisputeLocale = msgLangPick ?? locale;
  // 'message' = short request for correction; 'dossier' = itemised, printable.
  const [docKind, setDocKind] = useState<'message' | 'dossier'>('message');
  const [edited, setEdited] = useState<string | null>(null);
  const [printBlocked, setPrintBlocked] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (copyState !== 'copied') return;
    const id = setTimeout(() => setCopyState('idle'), 1800);
    return () => clearTimeout(id);
  }, [copyState]);

  if (!payslip) return <p className="pn-muted">{t('ui.panel.noLines')}</p>;

  const rows = checkRows(payslip, employerLines, verification);
  const rowLabel = (r: CheckRow, fn = label) => (r.kind === 'custom' ? (r.label ?? r.key) : fn(r.labelKey, r.label ?? r.key));
  const empGross = employerGross(rows);
  const grossDiff = empGross !== null ? Math.round((empGross - payslip.grossPay) * 100) / 100 : null;
  const grossFlag = grossDiff !== null && Math.abs(grossDiff) > DEFAULT_TOLERANCE_EUR;
  const netRow = rows.find((r) => r.kind === 'net');
  const netDiff = netRow && netRow.calculated !== null && netRow.employer !== null ? netRow.difference : null;

  let generated = '';
  if (verification) {
    const fixedT = i18n.getFixedT(msgLang);
    const msgLabel = makeLabelFn(fixedT, i18n, msgLang);
    const labels: Record<string, string> = {};
    for (const r of rows) labels[r.key] = rowLabel(r, msgLabel);
    // Only rows the UI flags go into the message (see isFlaggedRow).
    const shownRows = verification.rows.filter((r) => r.status === 'OK' || isFlaggedRow(r, employerLines));
    const flaggedOnly = { ...verification, rows: shownRows, totalDifference: computeTotalDifference(shownRows) };
    if (docKind === 'message') {
      generated = generateDisputeMessage({ result: flaggedOnly, payslip, locale: msgLang, labels });
    } else {
      const dossierDays = [...days.values()]
        .filter((d) => d.date >= period.start && d.date <= period.end)
        .map((d) => ({ date: d.date, entries: d.entries, lines: d.lines }));
      generated = generateDossier({
        result: flaggedOnly,
        payslip,
        locale: msgLang,
        labels,
        tes,
        paymentDate,
        days: dossierDays,
      });
    }
  }
  const msgText = edited ?? generated;

  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(msgText);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  const diffText = (n: number) => (Math.abs(n) < 0.005 ? fmtMoney(0, locale) : fmtMoneySigned(n, locale));

  return (
    <div className="pn-stack">
      <div className="pn-sum">
        <div>
          <span className="eyebrow">{t('ui.panel.calc')}</span>
          <div className="mono pn-sumv">{fmtMoney(payslip.grossPay, locale)}</div>
        </div>
        <div>
          <span className="eyebrow">{t('ui.panel.emp')}</span>
          <div className="mono pn-sumv">{empGross !== null ? fmtMoney(empGross, locale) : '—'}</div>
        </div>
        <div className={grossFlag ? 'pn-sum-flag' : undefined}>
          <span className="eyebrow">{t('ui.panel.diff')}</span>
          <div className="mono pn-sumv pn-sumd">{grossDiff !== null ? diffText(grossDiff) : '—'}</div>
        </div>
      </div>
      {netDiff !== null && (
        <p className={Math.abs(netDiff) > DEFAULT_TOLERANCE_EUR ? 'pn-hint pn-sum-flag' : 'pn-hint'}>
          {t('ui.panel.netDiff')}: <b className="mono">{diffText(netDiff)}</b>
        </p>
      )}
      <p className="pn-hint">{t('ui.panel.chkHint', { tol: fmtMoney(DEFAULT_TOLERANCE_EUR, locale) })}</p>

      <div className="pn-chk-scroll">
        <table className="ltab pn-chk">
          <thead>
            <tr>
              <th scope="col">{t('ui.panel.item')}</th>
              <th scope="col" className="r">
                {t('ui.panel.calc')}
              </th>
              <th scope="col" className="r">
                {t('ui.panel.emp')}
              </th>
              <th scope="col" className="r">
                {t('ui.panel.diff')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const lbl = rowLabel(r);
              const errId = `pn-chk-err-${r.key}`;
              const hasErr = drafts.errors.has(r.key);
              const cls = [r.flagged ? 'fl' : '', r.kind === 'gross' || r.kind === 'net' ? 'pn-sub-tot' : ''].filter(Boolean).join(' ');
              return (
                <tr key={r.key} className={cls || undefined}>
                  <td className="pn-chk-label">
                    {lbl}
                    {r.flagged && r.status && <span className="pn-flagnote">{t(`verify.status.${r.status}`)}</span>}
                    {hasErr && (
                      <span id={errId} className="pn-err">
                        {t('ui.panel.invalidAmount')}
                      </span>
                    )}
                  </td>
                  <td className="r mono">
                    {r.calculated !== null ? fmtMoney(shown(r.key, r.calculated), locale) : '—'}
                  </td>
                  <td className="r">
                    <span className="pn-empcell">
                      <input
                        className="einp"
                        inputMode="decimal"
                        autoComplete="off"
                        aria-label={t('ui.panel.empAria', { label: lbl })}
                        aria-invalid={hasErr ? true : undefined}
                        aria-describedby={hasErr ? errId : undefined}
                        value={drafts.text[r.key] ?? ''}
                        onChange={(e) => {
                          const v = e.target.value;
                          setDrafts((d) => ({ ...d, text: { ...d.text, [r.key]: v }, dirty: new Set(d.dirty).add(r.key) }));
                        }}
                        onBlur={() => commit(r.key)}
                        onKeyDown={onEnter(r.key)}
                      />
                      {r.kind === 'custom' && (
                        <button
                          type="button"
                          className="pn-xbtn"
                          aria-label={t('ui.panel.removeLine', { label: lbl })}
                          onClick={() => persist(upsertEmployerLine(employerLines, r.key, null))}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                            <path d="M6 6l12 12M18 6L6 18" />
                          </svg>
                        </button>
                      )}
                    </span>
                  </td>
                  <td className={r.flagged ? 'r mono pn-diff pn-diff-flag' : 'r mono pn-diff'}>
                    {r.difference !== null && r.employer !== null ? diffText(r.difference) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <fieldset className="pn-custom">
        <legend className="eyebrow">{t('ui.panel.customTitle')}</legend>
        <label className="fld pn-custom-label">
          {t('ui.panel.customLabel')}
          <input
            className="inp pn-sans"
            value={custom.label}
            placeholder={t('ui.panel.customDefault')}
            onChange={(e) => setCustom((c) => ({ ...c, label: e.target.value }))}
          />
        </label>
        <label className="fld pn-custom-amount">
          {t('ui.panel.customAmount')}
          <input
            className="inp"
            inputMode="decimal"
            value={custom.amount}
            aria-invalid={custom.error ? true : undefined}
            aria-describedby={custom.error ? 'pn-custom-err' : undefined}
            onChange={(e) => setCustom((c) => ({ ...c, amount: e.target.value, error: false }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCustom();
              }
            }}
          />
        </label>
        <button type="button" className="btn btn-quiet" onClick={addCustom}>
          {t('ui.panel.addLine')}
        </button>
        {custom.error && (
          <span id="pn-custom-err" className="pn-err pn-custom-err">
            {t('ui.panel.invalidAmount')}
          </span>
        )}
      </fieldset>

      {saveError && (
        <p className="pn-err" role="alert">
          {t('ui.panel.saveFailed')}
        </p>
      )}

      <div className="pn-composer">
        <div className="pn-row pn-row-wrap">
          <h2 className="pn-h3">{t('ui.panel.composer')}</h2>
          <span className="segc" role="group" aria-label={t('ui.panel.docKind')}>
            {(['message', 'dossier'] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={docKind === k}
                onClick={() => {
                  setDocKind(k);
                  setEdited(null);
                }}
              >
                {t(`ui.panel.docKind_${k}`)}
              </button>
            ))}
          </span>
          <span className="segc" role="group" aria-label={t('ui.panel.msgLang')}>
            {(['fi', 'sv', 'en'] as const).map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={msgLang === l}
                lang={l}
                onClick={() => {
                  setMsgLang(l);
                  setEdited(null);
                }}
              >
                {l.toUpperCase()}
              </button>
            ))}
          </span>
        </div>
        {verification ? (
          <>
            <label htmlFor="pn-msg" className="pn-hint">
              {docKind === 'dossier' ? t('ui.panel.dossierHint') : t('ui.panel.composerHint')}
            </label>
            <textarea id="pn-msg" className="msg" lang={msgLang} value={msgText} onChange={(e) => setEdited(e.target.value)} />
            <div className="pn-wrap">
              <button type="button" className="btn btn-ink" onClick={() => void copy()}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="8" y="8" width="12" height="12" rx="1.5" />
                  <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
                </svg>
                {copyState === 'copied' ? t('ui.panel.copied') : t('ui.panel.copy')}
              </button>
              {docKind === 'dossier' && (
                <button type="button" className="btn" onClick={() => setPrintBlocked(!printText(t('ui.panel.docKind_dossier'), msgText, msgLang))}>
                  {t('ui.panel.print')}
                </button>
              )}
              {edited !== null && (
                <button type="button" className="btn btn-quiet" onClick={() => setEdited(null)}>
                  {t('ui.panel.resetMsg')}
                </button>
              )}
            </div>
            <span className="sr-only" role="status">
              {copyState === 'copied' ? t('ui.panel.copied') : ''}
            </span>
            {printBlocked && (
              <p className="pn-err" role="alert">
                {t('ui.panel.printBlocked')}
              </p>
            )}
            {copyState === 'failed' && (
              <p className="pn-err" role="alert">
                {t('ui.panel.copyFailed')}
              </p>
            )}
          </>
        ) : (
          <p className="pn-muted">{t('ui.panel.noEmployer')}</p>
        )}
      </div>
    </div>
  );
}

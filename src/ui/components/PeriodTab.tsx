/**
 * Jakso tab: the whole pay period's payslip (lines, gross, deductions, net).
 */
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../store/useAppStore';
import { fmtDate, fmtHours, fmtMoney, minutesToHours, parseDecimal } from '../lib/format';
import { saveIncomeBeforePeriod } from '../model/actions';
import { usePaneeli } from '../model/PaneeliContext';
import { makeLabelFn } from './PanelLabels';
import { deductionBasis, lineBasis } from './PanelModel';
import { LineMath } from './LineMath';
import { PeriodNav } from './PeriodNav';

export function PeriodTab() {
  const { t, i18n } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const setPanelTab = useAppStore((s) => s.setPanelTab);
  const { period, result, tes, profile, payPeriodRecord, autoIncomeBefore, paymentDate, compliance } = usePaneeli();
  const label = makeLabelFn(t, i18n);
  const payslip = result.payslip;
  const units = { d: t('ui.panel.units.d'), month: t('ui.panel.units.month') };
  const [openLine, setOpenLine] = useState<string | null>(null);

  const heading = (
    <>
      <PeriodNav />
      {payslip && (
        <span className="mono pn-sub">
          {t('ui.panel.worked')} {fmtHours(minutesToHours(payslip.workedMinutes), locale)} h · {t('ui.panel.paidHrs')}{' '}
          {fmtHours(result.paidHours, locale)} h
        </span>
      )}
    </>
  );
  if (!payslip) {
    return (
      <div className="pn-stack">
        {heading}
        <p className="pn-muted">{t('ui.panel.noLines')}</p>
      </div>
    );
  }

  const rate = payslip.baseRate;
  const rateUnit = rate.unit === 'MONTHLY' ? t('unit.perMonth') : t('unit.perHour');
  const rateNote =
    rate.source === 'OVERRIDE'
      ? t('ui.panel.rateOverride')
      : rate.tesMinimum !== null && Math.abs(rate.tesMinimum - rate.effectiveRate) > 0.004
        ? t('ui.panel.rateTesAbove', { min: `${fmtMoney(rate.tesMinimum, locale)} ${rateUnit}` })
        : t('ui.panel.rateTes');
  const warnings = [
    ...new Map(payslip.warnings.filter((w) => w.code !== 'noTaxCard').map((w) => [w.messageKey, w])).values(),
  ];
  const deductions = payslip.deductions ?? [];

  return (
    <div className="pn-stack">
      {heading}
      <p className="pn-muted">
        {t('ui.panel.paymentDate')}: <b className="mono">{fmtDate(paymentDate, locale)}</b>
      </p>
      <p className="pn-muted">
        {t('ui.panel.rateSource')}:{' '}
        <b className="mono">
          {fmtMoney(rate.effectiveRate, locale)} {rateUnit}
        </b>{' '}
        ({rateNote})
      </p>

      {tes?.dataQuality && <p className="pn-dq">{t(`ui.profile.dataQualityNote.${tes.dataQuality}`)}</p>}

      {payslip.lines.length === 0 && <p className="pn-muted">{t('ui.panel.noLines')}</p>}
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
          {payslip.lines.map((l, i) => {
            const basis = lineBasis(l, locale, units);
            const open = openLine === l.key;
            const detailsId = `pn-math-${i}`;
            return (
              <Fragment key={`${l.key}-${i}`}>
                <tr className={result.flaggedKeys.has(l.key) ? 'fl' : undefined}>
                  <td>
                    <button type="button" className="pn-linebtn" aria-expanded={open} aria-controls={open ? detailsId : undefined} onClick={() => setOpenLine(open ? null : l.key)}>
                      {label(l.labelKey, l.key)}
                    </button>
                    {basis && <span className="mono pn-basis-inline">{basis}</span>}
                  </td>
                  <td className="mono pn-basis pn-nowrap">{basis}</td>
                  <td className="r mono">{fmtMoney(l.amount, locale)}</td>
                </tr>
                {open && (
                  <tr id={detailsId} className="pn-math">
                    <td colSpan={3}>
                      <LineMath lineKey={l.key} formula={basis ? `${basis} = ${fmtMoney(l.amount, locale)} €` : ''} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          <tr className="tot">
            <td>{t('ui.panel.grossCaps')}</td>
              <td className="pn-basis" />
            <td className="r mono">{fmtMoney(payslip.grossPay, locale)}</td>
          </tr>
        </tbody>
      </table>

      {[
        { title: t('ui.panel.benefits'), lines: payslip.benefits ?? [] },
        { title: t('ui.panel.reimbursements'), lines: payslip.reimbursements ?? [] },
      ]
        .filter((g) => g.lines.length > 0)
        .map((g) => (
          <table key={g.title} className="ltab">
            <caption className="pn-caption">{g.title}</caption>
            <tbody>
              {g.lines.map((l) => {
                const basis = lineBasis(l, locale, units);
                return (
                  <tr key={l.key} className={result.flaggedKeys.has(l.key) ? 'fl' : undefined}>
                    <td>
                      {label(l.labelKey, l.key)}
                      {basis && <span className="mono pn-basis-inline">{basis}</span>}
                    </td>
                    <td className="mono pn-basis pn-nowrap">{basis}</td>
                    <td className="r mono">{fmtMoney(l.amount, locale)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ))}
      {payslip.taxableGross !== undefined && (
        <p className="pn-muted">
          {t('ui.panel.taxable')}: <b className="mono">{fmtMoney(payslip.taxableGross, locale)}</b>
        </p>
      )}

      {profile?.taxCard?.annualIncomeLimit !== undefined && profile.taxCard.additionalRate !== undefined && (
        <IncomeBeforeField
          key={`${period.start}:${period.end}:${payPeriodRecord?.incomeEarnedBeforePeriod ?? ''}`}
          initial={payPeriodRecord?.incomeEarnedBeforePeriod}
          auto={autoIncomeBefore}
          onSave={(v) => saveIncomeBeforePeriod(profile.id, period, v)}
        />
      )}

      {payslip.netPay !== undefined ? (
        <table className="ltab">
          <caption className="sr-only">{t('ui.panel.deductions')}</caption>
          <tbody>
            {deductions.map((d) => {
              const basis = deductionBasis(d, locale);
              return (
                <tr key={d.key}>
                  <td>
                    {label(d.labelKey, d.key)}
                    {basis && <span className="mono pn-basis-inline">{basis}</span>}
                  </td>
                  <td className="mono pn-basis">{basis}</td>
                  <td className="r mono">{fmtMoney(-d.amount, locale)}</td>
                </tr>
              );
            })}
            <tr className="tot">
              <td>{t('ui.panel.netCaps')}</td>
              <td className="pn-basis" />
              <td className="r mono pn-net">{fmtMoney(payslip.netPay, locale)}</td>
            </tr>
          </tbody>
        </table>
      ) : (
        <p className="pn-muted">{t('ui.panel.noTax')}</p>
      )}

      {warnings.length > 0 && (
        <div className="pn-group">
          <span className="eyebrow">{t('ui.panel.warnings')}</span>
          <ul className="pn-warn">
            {warnings.map((w) => (
              <li key={w.messageKey}>{t(w.messageKey)}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="pn-group">
        <span className="eyebrow">{t('ui.panel.compliance')}</span>
        {compliance.length === 0 ? (
          <p className="pn-muted">{t('ui.panel.complianceNone')}</p>
        ) : (
          <ul className="pn-warn">
            {compliance.map((f) => (
              <li key={`${f.code}:${f.date}:${f.entryId ?? ''}`}>
                <span aria-hidden="true">{f.severity === 'violation' ? '⚠ ' : 'ℹ '}</span>
                {t(`ui.panel.compliance_${f.code}`, {
                  date: fmtDate(f.date, locale),
                  week: f.week?.slice(-2),
                  rest: fmtHours(minutesToHours(f.restMinutes ?? 0), locale),
                  required: fmtHours(minutesToHours(f.requiredMinutes ?? 0), locale),
                  holiday: f.holidayId ? t(`holiday.${f.holidayId}`) : '',
                })}
              </li>
            ))}
          </ul>
        )}
      </div>

      <button type="button" className="btn pn-self-start" onClick={() => setPanelTab('check')}>
        {t('ui.panel.compareBtn')}
      </button>
    </div>
  );
}

/** "Earned earlier this year": feeds the tax card's annual income limit. */
function IncomeBeforeField({
  initial,
  auto,
  onSave,
}: {
  initial: number | undefined;
  /** Summed from the logged shifts; used while the field is empty. */
  auto: number;
  onSave: (v: number | null) => Promise<void>;
}) {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const [text, setText] = useState(initial !== undefined ? fmtMoney(initial, locale).replace(/\s/g, '') : '');
  const [error, setError] = useState(false);
  const commit = () => {
    const empty = text.trim() === '';
    const v = empty ? null : parseDecimal(text);
    if (!empty && (v === null || v < 0)) {
      setError(true);
      return;
    }
    setError(false);
    if ((v ?? undefined) !== initial) onSave(v).catch(() => setError(true));
  };
  return (
    <label className="fld pn-ytd">
      {t('ui.panel.incomeBefore')}
      <input
        className="inp"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        placeholder={fmtMoney(auto, locale)}
        aria-invalid={error ? true : undefined}
        aria-describedby="pn-ytd-hint"
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
      />
      <span id="pn-ytd-hint" className="pn-hint">
        {error
          ? t('ui.panel.invalidAmount')
          : `${t('ui.panel.incomeBeforeHint')} ${text.trim() === '' ? t('ui.panel.incomeBeforeAuto', { amount: fmtMoney(auto, locale) }) : ''}`}
      </span>
    </label>
  );
}

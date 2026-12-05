/**
 * Jakso tab: the whole pay period's payslip (lines, gross, deductions, net).
 */
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../../store/useAppStore';
import { fmtHours, fmtMoney, fmtRange, minutesToHours } from '../lib/format';
import { usePaneeli } from '../model/PaneeliContext';
import { makeLabelFn } from './PanelLabels';
import { deductionBasis, lineBasis } from './PanelModel';

export function PeriodTab() {
  const { t, i18n } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const setPanelTab = useAppStore((s) => s.setPanelTab);
  const { period, result, tes } = usePaneeli();
  const label = makeLabelFn(t, i18n);
  const payslip = result.payslip;
  const units = { d: t('ui.panel.units.d'), month: t('ui.panel.units.month') };

  const heading = (
    <div className="pn-row pn-row-wrap">
      <h2 className="pn-h2">
        {t('ui.panel.period')} {fmtRange(period.start, period.end, locale)}
      </h2>
      {payslip && (
        <span className="mono pn-sub">
          {t('ui.panel.worked')} {fmtHours(minutesToHours(payslip.workedMinutes), locale)} h · {t('ui.panel.paidHrs')}{' '}
          {fmtHours(result.paidHours, locale)} h
        </span>
      )}
    </div>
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
            return (
              <tr key={`${l.key}-${i}`} className={result.flaggedKeys.has(l.key) ? 'fl' : undefined}>
                <td>
                  {label(l.labelKey, l.key)}
                  {basis && <span className="mono pn-basis-inline">{basis}</span>}
                </td>
                <td className="mono pn-basis pn-nowrap">{basis}</td>
                <td className="r mono">{fmtMoney(l.amount, locale)}</td>
              </tr>
            );
          })}
          <tr className="tot">
            <td>{t('ui.panel.grossCaps')}</td>
              <td className="pn-basis" />
            <td className="r mono">{fmtMoney(payslip.grossPay, locale)}</td>
          </tr>
        </tbody>
      </table>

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

      <button type="button" className="btn pn-self-start" onClick={() => setPanelTab('check')}>
        {t('ui.panel.compareBtn')}
      </button>
    </div>
  );
}

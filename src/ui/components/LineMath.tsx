/**
 * "Show the math" for one payslip line: the formula, the collective agreement
 * rule behind it and the days (with shift times) that earned it.
 */
import { useTranslation } from 'react-i18next';
import { explainLine } from '../../engine/verification';
import { useAppStore } from '../../store/useAppStore';
import { fmtHours, fmtMoney } from '../lib/format';
import { usePaneeli } from '../model/PaneeliContext';

export function LineMath({ lineKey, formula }: { lineKey: string; formula: string }) {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const { result, tes, days, period } = usePaneeli();
  if (!result.payslip) return null;
  const inPeriod = [...days.values()]
    .filter((d) => d.date >= period.start && d.date <= period.end)
    .map((d) => ({ date: d.date, entries: d.entries, lines: d.lines }));
  const x = explainLine(lineKey, { payslip: result.payslip, tes, locale, days: inPeriod });
  return (
    <div className="pn-mathbox">
      {formula && (
        <p>
          <span className="eyebrow">{t('ui.panel.mathFormula')}</span> <span className="mono">{formula}</span>
        </p>
      )}
      {x.basis && (
        <p>
          <span className="eyebrow">{t('ui.panel.mathRule')}</span> {x.basis}
        </p>
      )}
      {x.periodLevel && <p>{t('ui.panel.mathPeriod')}</p>}
      {x.days.length > 0 && (
        <ul className="pn-mathdays">
          {x.days.map((d) => (
            <li key={d.date} className="mono">
              {d.label}
              {d.shifts ? ` ${d.shifts}` : ''}: {d.quantity ? `${fmtHours(d.quantity, locale)} ${d.unit}, ` : ''}
              {fmtMoney(d.amount, locale)} €
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

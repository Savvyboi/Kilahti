/**
 * Commuting deduction helper: trips home ↔ work in a tax year, by car when a
 * trip starts or ends 00–05 and by the cheapest ticket otherwise.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { entriesBetween } from '../../../db/database';
import { commuteDeduction } from '../../../engine/commuteDeduction';
import type { CalendarEntry, CommuteSettings } from '../../../engine/types';
import { todayInHelsinki, useAppStore } from '../../../store/useAppStore';
import { fmtHours, fmtMoney } from '../../lib/format';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { updateProfile } from '../../model/actions';
import { usePaneeli } from '../../model/PaneeliContext';
import { NumField } from './shared';

const EMPTY: CalendarEntry[] = [];

export function CommuteTool() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const { profile } = usePaneeli();
  const [year, setYear] = useState(() => Number(todayInHelsinki().slice(0, 4)));
  const pid = profile?.id ?? '';
  const entries = useLiveQuery(() => entriesBetween(pid, `${year}-01-01`, `${year}-12-31`), [pid, year], EMPTY);
  if (!profile) return null;
  const settings: CommuteSettings = profile.commute ?? { kmOneWay: 0 };
  const save = (patch: Partial<CommuteSettings>) => void updateProfile(profile, { commute: { ...settings, ...patch } });
  const r = commuteDeduction({ entries, year, ...settings });
  const eur = (n: number | null) => (n === null ? '—' : `${fmtMoney(n, locale)} €`);

  return (
    <section className="tools-sec">
      <div className="pn-row">
        <h3 className="eyebrow">{t('ui.tools.commuteTitle', { year })}</h3>
        <div className="pn-btns">
          <button type="button" className="ibtn" aria-label={t('ui.tools.prevYear')} onClick={() => setYear((y) => y - 1)}>
            ‹
          </button>
          <button type="button" className="ibtn" aria-label={t('ui.tools.nextYear')} onClick={() => setYear((y) => y + 1)}>
            ›
          </button>
        </div>
      </div>
      <p className="tools-note">{t('ui.tools.commuteHint')}</p>
      <div className="tools-row">
        <NumField label={t('ui.tools.commuteKm')} value={settings.kmOneWay || undefined} min={0} onCommit={(v) => save({ kmOneWay: v ?? 0 })} />
        <NumField label={t('ui.tools.commuteTicket')} value={settings.publicTransportTripEur} min={0} onCommit={(v) => save({ publicTransportTripEur: v })} />
      </div>
      <label className="profile-check">
        <input type="checkbox" checked={settings.carAlways ?? false} onChange={(e) => save({ carAlways: e.target.checked || undefined })} />
        {t('ui.tools.commuteCarAlways')}
      </label>
      <table className="tools-table">
        <tbody>
          <tr>
            <td>{t('ui.tools.commuteShifts')}</td>
            <td className="r mono">{r.shifts}</td>
          </tr>
          <tr>
            <td>{t('ui.tools.commuteNight')}</td>
            <td className="r mono">{r.nightTrips}</td>
          </tr>
          <tr>
            <td>{t('ui.tools.commuteCar', { trips: r.carTrips, rate: fmtHours(r.rates.carPerKm, locale) })}</td>
            <td className="r mono">{eur(r.carCost)}</td>
          </tr>
          <tr>
            <td>{t('ui.tools.commutePt', { trips: r.publicTransportTrips })}</td>
            <td className="r mono">{eur(r.publicTransportCost)}</td>
          </tr>
          <tr className="pn-sub-tot">
            <td>{t('ui.tools.commuteTotal')}</td>
            <td className="r mono">{eur(r.total)}</td>
          </tr>
          <tr>
            <td>{t('ui.tools.commuteOmavastuu')}</td>
            <td className="r mono">-{fmtMoney(r.rates.omavastuu, locale)} €</td>
          </tr>
          <tr className="pn-sub-tot">
            <td>{t('ui.tools.commuteDeduction', { max: fmtMoney(r.rates.maxDeduction, locale) })}</td>
            <td className="r mono">{eur(r.deduction)}</td>
          </tr>
        </tbody>
      </table>
      {r.publicTransportCost === null && <p className="tools-err">{t('ui.tools.commuteNeedTicket')}</p>}
      {r.rates.kmRateEstimated && <p className="tools-note">{t('ui.tools.commuteEstimated', { year })}</p>}
      <p className="tools-note">{t('ui.tools.commuteNote')}</p>
    </section>
  );
}

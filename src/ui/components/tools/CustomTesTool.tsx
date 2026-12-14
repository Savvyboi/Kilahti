/**
 * Oma sopimus: fork a bundled TES into IndexedDB, edit its pay table, bonus
 * windows and overtime rules, and share it as a JSON file. Everything is
 * validated with the same schema as the bundled files.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteCustomTes, getDb, newId, saveCustomTes } from '../../../db/database';
import { CUSTOM_TES_PREFIX, forkTes, getTes, listTes } from '../../../engine/tes/registry';
import { parseTes } from '../../../engine/tes/schema';
import type { BonusRule, TesSchema } from '../../../engine/types';
import { useAppStore } from '../../../store/useAppStore';
import { fmtHours, parseDecimal } from '../../lib/format';
import { useLiveQuery } from '../../lib/useLiveQuery';
import { updateProfile } from '../../model/actions';
import { usePaneeli } from '../../model/PaneeliContext';
import { makeLabelFn } from '../PanelLabels';

const EMPTY: TesSchema[] = [];
const BONUS_KEYS = ['bonus.evening', 'bonus.night', 'bonus.saturday', 'bonus.eveningSunday', 'bonus.nightSunday'];

function suffix(): string {
  return newId().replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 6).padEnd(6, '0');
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A number input that keeps its text while typing and reports a number on blur. */
function Num({ label, value, onChange, step }: { label: string; value: number; onChange: (n: number) => void; step?: 'int' }) {
  const locale = useAppStore((s) => s.locale);
  const [text, setText] = useState(() => fmtHours(value, locale).replace(/\s/g, ''));
  const [bad, setBad] = useState(false);
  const commit = () => {
    const n = parseDecimal(text);
    const ok = n !== null && n >= 0 && (step !== 'int' || Number.isInteger(n));
    setBad(!ok);
    if (ok && n !== value) onChange(n);
  };
  return <input className="inp" inputMode="decimal" aria-label={label} aria-invalid={bad || undefined} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} />;
}

const DAYS = [1, 2, 3, 4, 5, 6, 7];

function BonusEditor({ rule, regions, onChange, onRemove }: { rule: BonusRule; regions: string[]; onChange: (r: BonusRule) => void; onRemove: () => void }) {
  const { t, i18n } = useTranslation();
  const label = makeLabelFn(t, i18n);
  const keys = BONUS_KEYS.includes(rule.nameKey) ? BONUS_KEYS : [rule.nameKey, ...BONUS_KEYS];
  return (
    <div className="tools-sec" style={{ border: '1px solid #CFC6B5', borderRadius: 4, padding: 10 }}>
      <div className="tools-row">
        <label className="fld">
          {t('ui.tools.tesBonusName')}
          <select className="inp" value={rule.nameKey} onChange={(e) => onChange({ ...rule, nameKey: e.target.value })}>
            {keys.map((k) => (
              <option key={k} value={k}>
                {label(k, k)}
              </option>
            ))}
          </select>
        </label>
        <label className="fld">
          {t('ui.panel.start')}
          <input className="inp" value={rule.startTime} onChange={(e) => onChange({ ...rule, startTime: e.target.value })} />
        </label>
        <label className="fld">
          {t('ui.panel.end')}
          <input className="inp" value={rule.endTime} onChange={(e) => onChange({ ...rule, endTime: e.target.value })} />
        </label>
        <label className="fld">
          {t('ui.tools.tesBonusType')}
          <select className="inp" value={rule.type} onChange={(e) => onChange({ ...rule, type: e.target.value as BonusRule['type'] })}>
            <option value="FIXED_EUR">€/h</option>
            <option value="PERCENTAGE">{t('ui.tools.tesPercentOfBase')}</option>
          </select>
        </label>
      </div>
      <div className="tools-row" role="group" aria-label={t('ui.tools.tesDays')}>
        {DAYS.map((d) => (
          <label key={d} className="profile-check" style={{ minHeight: 32 }}>
            <input
              type="checkbox"
              checked={rule.daysOfWeek.includes(d)}
              onChange={(e) =>
                onChange({ ...rule, daysOfWeek: e.target.checked ? [...rule.daysOfWeek, d].sort() : rule.daysOfWeek.filter((x) => x !== d) })
              }
            />
            {t(`weekday.${d}`).slice(0, 2)}
          </label>
        ))}
        <label className="profile-check" style={{ minHeight: 32 }}>
          <input type="checkbox" checked={rule.appliesOnPublicHoliday} onChange={(e) => onChange({ ...rule, appliesOnPublicHoliday: e.target.checked, ...(e.target.checked ? { excludeOnPublicHoliday: undefined } : {}) })} />
          {t('ui.tools.tesOnHolidays')}
        </label>
        <label className="profile-check" style={{ minHeight: 32 }}>
          <input type="checkbox" checked={rule.includeInOvertimeBase === true} onChange={(e) => onChange({ ...rule, includeInOvertimeBase: e.target.checked || undefined })} />
          {t('ui.tools.tesInOtBase')}
        </label>
      </div>
      <div className="tools-row">
        {regions.map((r) => (
          <label key={r} className="fld">
            {rule.type === 'PERCENTAGE' ? t('ui.tools.tesValuePct', { region: r }) : t('ui.tools.tesValueEur', { region: r })}
            <Num
              label={r}
              value={rule.type === 'PERCENTAGE' ? Math.round((rule.valueByRegion[r] ?? 0) * 10000) / 100 : (rule.valueByRegion[r] ?? 0)}
              onChange={(n) => onChange({ ...rule, valueByRegion: { ...rule.valueByRegion, [r]: rule.type === 'PERCENTAGE' ? n / 100 : n } })}
            />
          </label>
        ))}
        <button type="button" className="btn btn-quiet" onClick={onRemove}>
          {t('ui.tools.tesRemoveBonus')}
        </button>
      </div>
    </div>
  );
}

export function CustomTesTool() {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const { profile } = usePaneeli();
  const customs = useLiveQuery(() => getDb().customTes.toArray(), [], EMPTY);
  const [sourceId, setSourceId] = useState(profile?.tesId ?? '');
  const [selectedId, setSelectedId] = useState<string | null>(() => (profile && profile.tesId.startsWith(CUSTOM_TES_PREFIX) ? profile.tesId : null));
  const selected = customs.find((c) => c.id === selectedId) ?? null;
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  // listTes() includes the custom ones: recompute when they change.
  const all = useMemo(() => (customs ? listTes() : []), [customs]);

  const fork = async () => {
    const src = getTes(sourceId);
    if (!src) return;
    const copy = forkTes(src, suffix());
    await saveCustomTes(copy);
    setSelectedId(copy.id);
    setStatus({ kind: 'ok', text: t('ui.tools.tesForked') });
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed = parseTes(JSON.parse(await file.text()));
      // Imported files always become the user's own copy, never a bundled id.
      const tes = parsed.id.startsWith(CUSTOM_TES_PREFIX) ? parsed : { ...parsed, id: `${CUSTOM_TES_PREFIX}${parsed.id}-${suffix()}` };
      await saveCustomTes(tes);
      setSelectedId(tes.id);
      setStatus({ kind: 'ok', text: t('ui.tools.tesImported') });
    } catch (err) {
      setStatus({ kind: 'err', text: `${t('ui.tools.tesInvalid')} ${err instanceof Error ? err.message : ''}` });
    }
  };

  return (
    <>
      <section className="tools-sec">
        <h3 className="eyebrow">{t('ui.tools.tesTitle')}</h3>
        <p className="tools-note">{t('ui.tools.tesHint')}</p>
        <div className="tools-row">
          <label className="fld">
            {t('ui.tools.tesSource')}
            <select className="inp" value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
              {all.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name[locale] || x.name.fi}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn btn-ink" onClick={() => void fork()}>
            {t('ui.tools.tesFork')}
          </button>
        </div>
        <label className="fld">
          {t('ui.tools.tesImport')}
          <input className="inp" type="file" accept="application/json,.json" onChange={(e) => void onImport(e.target.files?.[0])} />
        </label>
        {customs.length > 0 && (
          <label className="fld">
            {t('ui.tools.tesOwn')}
            <select className="inp" value={selectedId ?? ''} onChange={(e) => setSelectedId(e.target.value || null)}>
              <option value="">–</option>
              {customs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name[locale] || c.name.fi}
                </option>
              ))}
            </select>
          </label>
        )}
        {status && (
          <p className={status.kind === 'ok' ? 'tools-ok' : 'tools-err'} role={status.kind === 'ok' ? 'status' : 'alert'} style={{ whiteSpace: 'pre-wrap' }}>
            {status.text}
          </p>
        )}
      </section>

      {selected && <TesEditor key={`${selected.id}:${JSON.stringify(selected).length}`} initial={selected} onStatus={setStatus} onDeleted={() => setSelectedId(null)} />}
    </>
  );
}

function TesEditor({
  initial,
  onStatus,
  onDeleted,
}: {
  initial: TesSchema;
  onStatus: (s: { kind: 'ok' | 'err'; text: string }) => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const locale = useAppStore((s) => s.locale);
  const { profile } = usePaneeli();
  const [draft, setDraft] = useState<TesSchema>(() => JSON.parse(JSON.stringify(initial)) as TesSchema);
  const save = async () => {
    try {
      const valid = parseTes(draft);
      await saveCustomTes(valid);
      onStatus({ kind: 'ok', text: t('ui.tools.tesSaved') });
    } catch (err) {
      onStatus({ kind: 'err', text: `${t('ui.tools.tesInvalid')} ${err instanceof Error ? err.message : ''}` });
    }
  };

  const set = (patch: Partial<TesSchema>) => setDraft((d) => ({ ...d, ...patch }));
  const setTierRate = (vi: number, ti: number, region: string, n: number) =>
    setDraft((d) => {
      const v = d.vaativuustasot.map((vt, i) =>
        i !== vi ? vt : { ...vt, tiers: vt.tiers.map((tier, j) => (j !== ti ? tier : { ...tier, ratesByRegion: { ...tier.ratesByRegion, [region]: n } })) },
      );
      return { ...d, vaativuustasot: v };
    });

  return (
    <section className="tools-sec">
          <div className="tools-row">
            <label className="fld">
              {t('ui.tools.tesNameFi')}
              <input className="inp profile-sans" value={draft.name.fi} onChange={(e) => set({ name: { ...draft.name, fi: e.target.value } })} />
            </label>
            <label className="fld">
              {t('ui.tools.tesNameEn')}
              <input className="inp profile-sans" value={draft.name.en} onChange={(e) => set({ name: { ...draft.name, en: e.target.value } })} />
            </label>
          </div>
          <div className="tools-row">
            <label className="fld">
              {t('ui.tools.tesValidFrom')}
              <input className="inp" type="date" value={draft.validFrom} onChange={(e) => set({ validFrom: e.target.value })} />
            </label>
            <label className="fld">
              {t('ui.tools.tesValidTo')}
              <input className="inp" type="date" value={draft.validTo} onChange={(e) => set({ validTo: e.target.value })} />
            </label>
          </div>
          <div className="tools-row">
            <label className="fld">
              {t('ui.tools.tesWeekly')}
              <Num label={t('ui.tools.tesWeekly')} value={draft.standardWeeklyHours} onChange={(n) => set({ standardWeeklyHours: n })} />
            </label>
            <label className="fld">
              {t('ui.tools.tesDivisor')}
              <Num label={t('ui.tools.tesDivisor')} value={draft.monthlyToHourlyDivisor} onChange={(n) => set({ monthlyToHourlyDivisor: n })} />
            </label>
            <label className="fld">
              {t('ui.tools.tesSunday')}
              <Num label={t('ui.tools.tesSunday')} value={draft.sundayMultiplier * 100} onChange={(n) => set({ sundayMultiplier: n / 100 })} />
            </label>
          </div>

          <h3 className="eyebrow">{t('ui.tools.tesOvertime')}</h3>
          <div className="tools-row">
            <label className="fld">
              {t('ui.tools.tesDailyThreshold')}
              <Num label={t('ui.tools.tesDailyThreshold')} value={draft.overtime.dailyThresholdHours} onChange={(n) => set({ overtime: { ...draft.overtime, dailyThresholdHours: n } })} />
            </label>
            <label className="fld">
              {t('ui.tools.tesWeeklyThreshold')}
              <Num label={t('ui.tools.tesWeeklyThreshold')} value={draft.overtime.weeklyThresholdHours} onChange={(n) => set({ overtime: { ...draft.overtime, weeklyThresholdHours: n } })} />
            </label>
            <label className="fld">
              {t('ui.tools.tesFirstTier')}
              <Num label={t('ui.tools.tesFirstTier')} value={draft.overtime.dailyFirstTierHours} onChange={(n) => set({ overtime: { ...draft.overtime, dailyFirstTierHours: n } })} />
            </label>
          </div>

          <h3 className="eyebrow">{t('ui.tools.tesPayTable')}</h3>
          {draft.vaativuustasot.map((vt, vi) => (
            <table key={vt.id} className="tools-table">
              <caption style={{ textAlign: 'left', fontWeight: 600, padding: '4px 0' }}>
                {(vt.label[locale] || vt.label.fi) + ` (${vt.unit === 'MONTHLY' ? t('unit.perMonth') : t('unit.perHour')})`}
              </caption>
              <thead>
                <tr>
                  <th>{t('ui.tools.tesYears')}</th>
                  {draft.regions.map((r) => (
                    <th key={r} className="r">
                      {r}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {vt.tiers.map((tier, ti) => (
                  <tr key={ti}>
                    <td className="mono">{tier.minYears}+</td>
                    {draft.regions.map((r) => (
                      <td key={r}>
                        <Num label={`${vt.id} ${tier.minYears} ${r}`} value={tier.ratesByRegion[r] ?? 0} onChange={(n) => setTierRate(vi, ti, r, n)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ))}

          <h3 className="eyebrow">{t('ui.tools.tesBonuses')}</h3>
          {draft.bonusRules.map((rule, i) => (
            <BonusEditor
              key={rule.id}
              rule={rule}
              regions={draft.regions}
              onChange={(r) => set({ bonusRules: draft.bonusRules.map((x, j) => (j === i ? r : x)) })}
              onRemove={() => set({ bonusRules: draft.bonusRules.filter((_, j) => j !== i) })}
            />
          ))}
          <div className="tools-actions">
            <button
              type="button"
              className="btn"
              onClick={() =>
                set({
                  bonusRules: [
                    ...draft.bonusRules,
                    {
                      id: `rule-${suffix()}`,
                      nameKey: 'bonus.evening',
                      daysOfWeek: [1, 2, 3, 4, 5],
                      startTime: '18:00',
                      endTime: '24:00',
                      type: 'FIXED_EUR',
                      valueByRegion: Object.fromEntries(draft.regions.map((r) => [r, 1])),
                      appliesOnPublicHoliday: false,
                    },
                  ],
                })
              }
            >
              {t('ui.tools.tesAddBonus')}
            </button>
          </div>

          <div className="tools-actions">
            <button type="button" className="btn btn-ink" onClick={() => void save()}>
              {t('ui.tools.tesSave')}
            </button>
            {profile && (
              <button
                type="button"
                className="btn"
                disabled={profile.tesId === draft.id}
                onClick={() => void save().then(() => updateProfile(profile, { tesId: draft.id }))}
              >
                {profile.tesId === draft.id ? t('ui.tools.tesInUse') : t('ui.tools.tesUse')}
              </button>
            )}
            <button type="button" className="btn" onClick={() => download(`${draft.id}.json`, JSON.stringify(draft, null, 2))}>
              {t('ui.tools.tesExport')}
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              disabled={profile?.tesId === draft.id}
              onClick={() => void deleteCustomTes(draft.id).then(() => onDeleted())}
            >
              {t('ui.tools.tesDelete')}
            </button>
          </div>
          {profile?.tesId === draft.id && <p className="tools-note">{t('ui.tools.tesDeleteInUse')}</p>}
        </section>
  );
}

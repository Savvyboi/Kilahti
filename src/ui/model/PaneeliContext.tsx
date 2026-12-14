/**
 * Shared data for the Paneeli UI: loads the active profile, entries and pay
 * period from IndexedDB (live), runs the engine and exposes the results.
 * Components read it with `usePaneeli()`.
 */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { entriesBetween, getDb, getSetting, listShiftTemplates, type PayPeriod, type ShiftTemplate } from '../../db/database';
import { checkCompliance, type ComplianceFinding } from '../../engine/compliance';
import { getTes, setCustomTes } from '../../engine/tes/registry';
import type { CalendarEntry, TesSchema, UserProfile } from '../../engine/types';
import { useAppStore, todayInHelsinki } from '../../store/useAppStore';
import { DEFAULT_PAY_PERIOD, isPayPeriodConfig, paymentDateFor, periodFor, type DateRange, type PayPeriodConfig } from '../lib/periods';
import { addDays, isoWeekNumber, monthGrid } from '../lib/time';
import { useLiveQuery } from '../lib/useLiveQuery';
import { ensureActiveProfile } from './actions';
import { computeDays, computePeriod, computeWeekTotals, incomeEarlierInPaymentYear, type DayResult, type PeriodResult, type WeekTotal } from './compute';

export interface PaneeliData {
  ready: boolean;
  profile: UserProfile | null;
  tes: TesSchema | undefined;
  templates: ShiftTemplate[];
  periodConfig: PayPeriodConfig;
  /** First day of any one jakso (jaksotyö). */
  jaksoAnchor: string;
  /** The date the panel is about: selectedDate, else today if in the shown month, else the 1st. */
  focusDate: string;
  /** Pay period containing focusDate. */
  period: DateRange;
  /** Calendar grid for the shown month (weeks of 7 YYYY-MM-DD dates). */
  weeks: string[][];
  weekTotals: WeekTotal[];
  /** Entries in the grid range ∪ period range, plus the day before. */
  entries: CalendarEntry[];
  days: Map<string, DayResult>;
  payPeriodRecord: PayPeriod | undefined;
  /** This year's earlier gross pay summed from logged shifts (tax card income limit). */
  autoIncomeBefore: number;
  /** Payday of the current period. */
  paymentDate: string;
  /** Working Time Act findings for the current period. */
  compliance: ComplianceFinding[];
  result: PeriodResult;
}

const Ctx = createContext<PaneeliData | null>(null);

// oxlint-disable-next-line react/only-export-components -- the hook belongs with its provider
export function usePaneeli(): PaneeliData {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePaneeli must be used inside <PaneeliProvider>');
  return v;
}

const EMPTY: CalendarEntry[] = [];
const EMPTY_TES: TesSchema[] = [];
/** A Monday; anchors 2- and 3-week jaksot when pay periods are not two-weekly. */
const DEFAULT_JAKSO_ANCHOR = '2026-01-05';

export function PaneeliProvider({ children }: { children: ReactNode }) {
  const selectedMonth = useAppStore((s) => s.selectedMonth);
  const selectedDate = useAppStore((s) => s.selectedDate);
  const setActiveProfileId = useAppStore((s) => s.setActiveProfileId);
  const openProfileSheet = useAppStore((s) => s.openProfileSheet);
  const [bootstrapped, setBootstrapped] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void ensureActiveProfile().then(({ id, created }) => {
      if (cancelled) return;
      setActiveProfileId(id);
      if (created) openProfileSheet();
      setBootstrapped(true);
    });
    return () => {
      cancelled = true;
    };
  }, [setActiveProfileId, openProfileSheet]);

  // The user's own TES files: registered before anything below looks a TES up.
  const customTes = useLiveQuery(() => getDb().customTes.toArray(), [], EMPTY_TES);
  setCustomTes(customTes);

  const activeProfileId = useAppStore((s) => s.activeProfileId);
  const profile = useLiveQuery(
    async () => (activeProfileId ? ((await getDb().profiles.get(activeProfileId)) ?? null) : null),
    [activeProfileId],
    null as UserProfile | null,
  );
  const periodConfigRaw = useLiveQuery(() => getSetting('payPeriod'), [], undefined as unknown);
  const periodConfig = isPayPeriodConfig(periodConfigRaw) ? periodConfigRaw : DEFAULT_PAY_PERIOD;
  const templates = useLiveQuery(() => listShiftTemplates(), [], [] as ShiftTemplate[]);

  const today = todayInHelsinki();
  const focusDate =
    selectedDate ?? (today.slice(0, 7) === selectedMonth ? today : `${selectedMonth}-01`);
  const rawPeriod = periodFor(focusDate, periodConfig);
  // Keep the same object while the focus moves inside one period, so the engine
  // does not recompute on every arrow key.
  const period = useMemo<DateRange>(
    () => ({ start: rawPeriod.start, end: rawPeriod.end }),
    [rawPeriod.start, rawPeriod.end],
  );
  const weeks = useMemo(() => monthGrid(selectedMonth), [selectedMonth]);
  const rangeStart = weeks[0][0] < period.start ? weeks[0][0] : period.start;
  const lastWeek = weeks[weeks.length - 1];
  const rangeEnd = lastWeek[6] > period.end ? lastWeek[6] : period.end;
  // Weekly / jakso overtime for a week or jakso ending in this period also counts the
  // shifts before the period start (up to a 3-week jakso), and a sick day needs the
  // start of its sick run (full-pay days run up to 56+ days), so load 90 days back.
  const contextStart = addDays(rangeStart < period.start ? rangeStart : period.start, -90);
  const loadStart = contextStart < rangeStart ? contextStart : rangeStart;
  // Jaksot start on the profile's jakso start date, else follow the two-week pay period anchor.
  const jaksoAnchor =
    profile?.jaksoStartDate ?? (periodConfig.kind === 'TWO_WEEKS' ? periodConfig.anchor : DEFAULT_JAKSO_ANCHOR);

  const loaded = useLiveQuery(
    () => (activeProfileId ? entriesBetween(activeProfileId, loadStart, rangeEnd) : Promise.resolve(EMPTY)),
    [activeProfileId, loadStart, rangeEnd],
    EMPTY,
  );
  // One extra day before the grid, so a night shift spilling into the first grid
  // day still shows as an overnight ghost there.
  const spillStart = addDays(rangeStart, -1);
  const entries = useMemo(() => loaded.filter((e) => e.date >= spillStart), [loaded, spillStart]);
  const liveRecord = useLiveQuery(
    async () =>
      profile
        ? (await getDb().payPeriods.where('profileId').equals(profile.id).toArray()).find(
            (p) => p.start === period.start && p.end === period.end,
          )
        : undefined,
    [profile?.id, period.start, period.end],
    undefined as PayPeriod | undefined,
  );
  // The live query keeps its previous value until the new one arrives: never pair
  // one period with another period's employer payslip.
  const payPeriodRecord =
    liveRecord && liveRecord.start === period.start && liveRecord.end === period.end ? liveRecord : undefined;

  // customTes is a dependency: getTes reads the registry it was just put into.
  const tes = useMemo(() => (profile && customTes ? getTes(profile.tesId) : undefined), [profile, customTes]);
  const days = useMemo(
    () => computeDays(profile, tes, loaded, { start: spillStart, end: rangeEnd }),
    [profile, tes, loaded, spillStart, rangeEnd],
  );
  const weekTotals = useMemo(() => computeWeekTotals(weeks, days, isoWeekNumber), [weeks, days]);
  const periodEntries = useMemo(
    () => loaded.filter((e) => e.date >= contextStart && e.date <= period.end),
    [loaded, contextStart, period.end],
  );
  const employerLines = payPeriodRecord?.employerPayslip;
  const paymentDate = paymentDateFor(period, periodConfig);
  // The tax card's income limit needs this year's earlier pay: summed from the
  // logged shifts unless the user typed the amount in.
  const needsYtd = profile?.taxCard?.annualIncomeLimit !== undefined && profile.taxCard.additionalRate !== undefined;
  const ytdStart = `${Number(paymentDate.slice(0, 4)) - 1}-10-01`;
  const ytdEntries = useLiveQuery(
    () =>
      needsYtd && activeProfileId && period.start > ytdStart
        ? entriesBetween(activeProfileId, ytdStart, addDays(period.start, -1))
        : Promise.resolve(EMPTY),
    [activeProfileId, needsYtd, ytdStart, period.start],
    EMPTY,
  );
  const autoIncomeBefore = useMemo(
    () =>
      profile && needsYtd ? incomeEarlierInPaymentYear(profile, tes, ytdEntries, period, periodConfig, jaksoAnchor) : 0,
    [profile, needsYtd, tes, ytdEntries, period, periodConfig, jaksoAnchor],
  );
  const incomeBefore = payPeriodRecord?.incomeEarnedBeforePeriod ?? autoIncomeBefore;
  const result = useMemo(
    () => computePeriod(profile, tes, periodEntries, period, employerLines ?? [], days, incomeBefore, jaksoAnchor, paymentDate),
    [profile, tes, periodEntries, period, employerLines, days, incomeBefore, jaksoAnchor, paymentDate],
  );

  const compliance = useMemo(
    () => (profile ? checkCompliance({ entries: loaded, model: profile.workingTimeModel, start: period.start, end: period.end, tes }) : []),
    [profile, loaded, period, tes],
  );

  const value: PaneeliData = {
    ready: bootstrapped && profile !== null,
    profile,
    tes,
    templates,
    periodConfig,
    jaksoAnchor,
    focusDate,
    period,
    weeks,
    weekTotals,
    entries,
    days,
    payPeriodRecord,
    autoIncomeBefore,
    paymentDate,
    compliance,
    result,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

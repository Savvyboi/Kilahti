/**
 * Overtime (ylityö) calculation for the Finnish working time models.
 *
 * GENERAL (yleistyöaika): daily OT over the daily threshold (first tier at
 * +50 %, rest at +100 %), then weekly OT (ISO weeks, Mon–Sun) on the regular
 * minutes (worked minus daily OT) above the weekly threshold, at the weekly
 * multiplier (counted as tier50).
 *
 * PERIOD_2W / PERIOD_3W (jaksotyö): no daily OT; minutes over the period
 * threshold, first tier at +50 % (12 h per 2-week / 18 h per 3-week jakso unless
 * the TES says otherwise, Työaikalaki 872/2019 § 20), rest at +100 %.
 *
 * Keskeytynyt jakso: `thresholdReductionMinutesByDate` (absences in a jakso, see
 * `jaksoThresholdReductions` in the calculator) lowers that jakso's threshold,
 * never below zero. The first-tier hours stay as they are.
 *
 * Minutes are integers throughout. Pure TypeScript.
 */
import type { OvertimeResult, OvertimeRules, WorkingTimeModel } from './types';

export interface OvertimeInput {
  /** Worked (paid) minutes per local date YYYY-MM-DD. */
  workedMinutesByDate: Record<string, number>;
  rules: OvertimeRules;
  model: WorkingTimeModel;
  /** First day of the first jaksotyö period. Defaults to the earliest date in the input. */
  periodAnchorDate?: string;
  /** Jaksotyö only: minutes to take off the threshold of the jakso containing each date. */
  thresholdReductionMinutesByDate?: Record<string, number>;
}

type Detail = OvertimeResult['details'][number];

const DAY_MS = 86_400_000;

function hoursToMinutes(h: number): number {
  return Math.round(h * 60);
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function parseDate(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`Invalid date (expected YYYY-MM-DD): "${date}"`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fmt(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** ISO week key 'YYYY-Www' for a YYYY-MM-DD date. */
export function isoWeekKey(date: string): string {
  const ms = parseDate(date);
  const dow = new Date(ms).getUTCDay() || 7; // 1..7
  const thursday = new Date(ms + (4 - dow) * DAY_MS);
  const year = thursday.getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1);
  const week = Math.floor((thursday.getTime() - jan1) / DAY_MS / 7) + 1;
  return `${year}-W${pad(week)}`;
}

function sortedEntries(byDate: Record<string, number>): Array<[string, number]> {
  return Object.entries(byDate)
    .map(([d, m]): [string, number] => [d, Math.max(0, Math.round(m))])
    .sort(([a], [b]) => a.localeCompare(b));
}

function splitTiers(over: number, firstTier: number): { tier50: number; tier100: number } {
  const tier50 = Math.min(over, firstTier);
  return { tier50, tier100: over - tier50 };
}

function calculateGeneral(entries: Array<[string, number]>, rules: OvertimeRules): OvertimeResult {
  const dailyThreshold = hoursToMinutes(rules.dailyThresholdHours);
  const dailyFirstTier = hoursToMinutes(rules.dailyFirstTierHours);
  const weeklyThreshold = hoursToMinutes(rules.weeklyThresholdHours);

  const daily: Detail[] = [];
  const weeklyRegular = new Map<string, number>();
  let tier50 = 0;
  let tier100 = 0;

  for (const [date, worked] of entries) {
    const over = Math.max(0, worked - dailyThreshold);
    if (over > 0) {
      const t = splitTiers(over, dailyFirstTier);
      daily.push({ kind: 'DAILY', key: date, tier50Minutes: t.tier50, tier100Minutes: t.tier100 });
      tier50 += t.tier50;
      tier100 += t.tier100;
    }
    const wk = isoWeekKey(date);
    weeklyRegular.set(wk, (weeklyRegular.get(wk) ?? 0) + worked - over);
  }

  const weekly: Detail[] = [];
  for (const [wk, regular] of [...weeklyRegular.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const over = regular - weeklyThreshold;
    if (over > 0) {
      weekly.push({ kind: 'WEEKLY', key: wk, tier50Minutes: over, tier100Minutes: 0 });
      tier50 += over;
    }
  }

  return { tier50Minutes: tier50, tier100Minutes: tier100, details: [...daily, ...weekly] };
}

/**
 * Hours at the first-tier (+50 %) rate per jakso. Työaikalaki 872/2019 § 20: the
 * first 12 overtime hours of a 2-week jakso and the first 18 hours of a 3-week
 * jakso. A TES may set its own value per period length; the legacy
 * `periodFirstTierHours` is used for both lengths when no specific value is set.
 */
export function periodFirstTierHours(rules: OvertimeRules, model: 'PERIOD_2W' | 'PERIOD_3W'): number {
  const specific = model === 'PERIOD_2W' ? rules.period2wFirstTierHours : rules.period3wFirstTierHours;
  return specific ?? rules.periodFirstTierHours ?? (model === 'PERIOD_2W' ? 12 : 18);
}

function calculatePeriod(
  entries: Array<[string, number]>,
  rules: OvertimeRules,
  model: 'PERIOD_2W' | 'PERIOD_3W',
  anchorDate: string | undefined,
  reductions: Record<string, number> = {},
): OvertimeResult {
  const lengthDays = model === 'PERIOD_2W' ? 14 : 21;
  const thresholdHours =
    model === 'PERIOD_2W' ? (rules.period2wThresholdHours ?? 80) : (rules.period3wThresholdHours ?? 120);
  const threshold = hoursToMinutes(thresholdHours);
  const firstTier = hoursToMinutes(periodFirstTierHours(rules, model));

  const result: OvertimeResult = { tier50Minutes: 0, tier100Minutes: 0, details: [] };
  if (entries.length === 0) return result;

  const anchor = parseDate(anchorDate ?? entries[0][0]);
  const periods = new Map<number, number>();
  for (const [date, worked] of entries) {
    const idx = Math.floor((parseDate(date) - anchor) / DAY_MS / lengthDays);
    periods.set(idx, (periods.get(idx) ?? 0) + worked);
  }

  const reductionByIdx = new Map<number, number>();
  for (const [date, minutes] of Object.entries(reductions)) {
    const idx = Math.floor((parseDate(date) - anchor) / DAY_MS / lengthDays);
    reductionByIdx.set(idx, (reductionByIdx.get(idx) ?? 0) + Math.max(0, Math.round(minutes)));
  }

  for (const [idx, worked] of [...periods.entries()].sort(([a], [b]) => a - b)) {
    const over = worked - Math.max(0, threshold - (reductionByIdx.get(idx) ?? 0));
    if (over <= 0) continue;
    const t = splitTiers(over, firstTier);
    result.details.push({
      kind: 'PERIOD',
      key: fmt(anchor + idx * lengthDays * DAY_MS),
      tier50Minutes: t.tier50,
      tier100Minutes: t.tier100,
    });
    result.tier50Minutes += t.tier50;
    result.tier100Minutes += t.tier100;
  }
  return result;
}

/**
 * Calculates overtime minutes. Multipliers are NOT applied here: callers
 * price tier50 minutes with the first-tier/weekly multiplier and tier100
 * minutes with the second-tier multiplier.
 */
export function calculateOvertime(input: OvertimeInput): OvertimeResult {
  const entries = sortedEntries(input.workedMinutesByDate);
  if (input.model === 'GENERAL') return calculateGeneral(entries, input.rules);
  return calculatePeriod(entries, input.rules, input.model, input.periodAnchorDate, input.thresholdReductionMinutesByDate);
}

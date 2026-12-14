/**
 * Milestone vault: experience steps (kokemuslisä), the variable-hours review
 * and the time bank. PURE TypeScript.
 *
 * Variable working hours (Työsopimuslaki 55/2001, 1 luku 11 a §, as amended
 * after HE 60/2022): the employer must review at least every 12 months whether
 * the agreed hours match the hours actually worked, and the employee can ask
 * to change the minimum when the hours of the previous six months show it is
 * too low. Kilahti shows the averages; it does not decide the outcome.
 */
import { resolveTier } from './payTableResolver';
import { resolveRegionValue } from './regions';
import type { CalendarEntry, MilestoneSettings, TesSchema, TimeBankEntry, UserProfile } from './types';

function addYears(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const leap = (yy: number) => (yy % 4 === 0 && yy % 100 !== 0) || yy % 400 === 0;
  const day = m === 2 && d === 29 && !leap(y + n) ? 28 : d;
  return `${y + n}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  const yy = Math.floor(idx / 12);
  const mm = (idx % 12) + 1;
  const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
  return `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

function addDays(date: string, n: number): string {
  const t = new Date(`${date}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** How many days ahead an experience step is announced. */
export const EXPERIENCE_ALERT_DAYS = 30;

export interface ExperienceStep {
  /** The profile's experience years look out of date: the next year was reached on or before asOf. */
  yearReached: boolean;
  /** Next pay-table step: years and the date it is reached, or null when there is no higher tier. */
  nextTier: { minYears: number; date: string; rate: number } | null;
  /** The next step is reached within EXPERIENCE_ALERT_DAYS of asOf: check the next payslips. */
  soon: boolean;
}

/** When the next kokemuslisä step of the profile's pay group is reached. Null without the date setting or a TES rate. */
export function experienceStep(profile: UserProfile, tes: TesSchema | undefined, asOf: string): ExperienceStep | null {
  const next = profile.milestones?.experienceNextYearDate;
  if (!tes || !next) return null;
  const current = resolveTier(profile, tes, asOf);
  if (!current) return null;
  const tiers = current.vaativuustaso.tiers;
  const higher = tiers.filter((t) => t.minYears > profile.experienceYears).sort((a, b) => a.minYears - b.minYears)[0];
  const tierDate = higher ? addYears(next, higher.minYears - profile.experienceYears - 1) : null;
  return {
    yearReached: next <= asOf,
    soon: tierDate !== null && tierDate <= addDays(asOf, EXPERIENCE_ALERT_DAYS),
    nextTier: higher
      ? {
          minYears: higher.minYears,
          date: tierDate!,
          rate: resolveRegionValue(higher.ratesByRegion, profile.region, tes.regions) ?? 0,
        }
      : null,
  };
}

export interface HoursReview {
  /** Average weekly hours worked in the 26 weeks before asOf. */
  avgWeekly6m: number;
  /** Average weekly hours worked in the 52 weeks before asOf. */
  avgWeekly12m: number;
  contractMinWeeklyHours?: number;
  /** avg over 6 months exceeds the contract minimum. */
  aboveMinimum: boolean;
  /** Next review date (12 months after the last review, or after the employment start). */
  nextReviewDate: string | null;
  reviewDue: boolean;
}

export function hoursReview(entries: CalendarEntry[], settings: MilestoneSettings | undefined, employmentStartDate: string | undefined, asOf: string): HoursReview {
  const avg = (weeks: number) => {
    const from = addDays(asOf, -7 * weeks);
    let minutes = 0;
    for (const e of entries) {
      if (e.type !== 'WORK_SHIFT' || !e.startIso || !e.endIso || e.date < from || e.date >= asOf) continue;
      minutes += Math.max(0, (Date.parse(e.endIso) - Date.parse(e.startIso)) / 60000 - (e.unpaidBreakMinutes ?? 0));
    }
    return Math.round((minutes / 60 / weeks) * 10) / 10;
  };
  const avgWeekly6m = avg(26);
  const base = settings?.lastHoursReviewDate ?? employmentStartDate;
  let nextReviewDate: string | null = null;
  if (base) {
    nextReviewDate = addMonths(base, 12);
    // Without a newer review, roll forward to the first anniversary on or after the last review.
    if (!settings?.lastHoursReviewDate) while (nextReviewDate < asOf && addMonths(nextReviewDate, 12) <= asOf) nextReviewDate = addMonths(nextReviewDate, 12);
  }
  const min = settings?.contractMinWeeklyHours;
  return {
    avgWeekly6m,
    avgWeekly12m: avg(52),
    contractMinWeeklyHours: min,
    aboveMinimum: min !== undefined && avgWeekly6m > min,
    nextReviewDate,
    reviewDue: nextReviewDate !== null && nextReviewDate <= asOf,
  };
}

/** Time bank balance in hours (two decimals). */
export function timeBankBalance(ledger: readonly TimeBankEntry[] | undefined): number {
  const total = (ledger ?? []).reduce((s, e) => s + Math.round(e.hours * 100), 0);
  return total / 100;
}

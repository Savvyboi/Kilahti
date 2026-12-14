/**
 * Shared domain types for the Kilahti calculation engine.
 * PURE TypeScript: no React, no browser APIs.
 *
 * Money convention: every monetary value crossing a module boundary is a
 * `number` of EUR rounded to 2 decimals (cents). Internal arithmetic MUST use
 * `decimal.js` via the helpers in `./money.ts`, never raw float math.
 */

export type Locale = 'fi' | 'en' | 'sv';
export type LocalizedText = { fi: string; en: string; sv?: string };

export type Region = 'PKS' | 'MUU_SUOMI' | 'KL_1' | 'KL_2';
export type EmploymentType = 'HOURLY' | 'MONTHLY';
export type WorkingTimeModel = 'GENERAL' | 'PERIOD_2W' | 'PERIOD_3W';
/**
 * Age band for statutory contributions. UNDER_17: no TyEL (TyEL starts the month
 * after the 17th birthday). UNDER_18: aged 17. OVER_TYEL_AGE: past the TyEL upper
 * age (68, 69 or 70 by year of birth), no TyEL.
 */
export type AgeGroup = 'UNDER_17' | 'UNDER_18' | '18_TO_64' | '65_PLUS' | 'OVER_TYEL_AGE';

export interface TaxCard {
  baseRate: number; // 0.185 = 18.5 %
  additionalRate?: number; // applied to income above annualIncomeLimit
  annualIncomeLimit?: number; // EUR, cumulative limit for the year (tulorajа)
}

export interface UserProfile {
  id: string;
  /** Name shown in the profile switcher (employer mode). */
  displayName?: string;
  tesId: string; // e.g. 'kaupan-tes-2026' | 'custom'
  jobTitleId?: string;
  vaativuustasoId?: string;
  experienceYears: number;
  region: Region;
  employmentType: EmploymentType;
  manualBaseRateOverride?: number; // EUR/h or EUR/month
  personalBonusEur?: number; // EUR/h (HOURLY) or EUR/month (MONTHLY)
  responsibilityBonusEur?: number; // EUR/h (HOURLY) or EUR/month (MONTHLY)
  workingTimeModel: WorkingTimeModel;
  ageGroup: AgeGroup;
  /**
   * Date of birth (YYYY-MM-DD). When set, the TyEL and unemployment insurance age
   * limits are worked out from it on each payment date and `ageGroup` is ignored.
   */
  birthDate?: string;
  /**
   * Keskituntiansio (KTA, average hourly earnings) from the payslip or the
   * employer, EUR/h. Used for sick pay and holiday pay of hourly workers instead
   * of the base hourly rate.
   */
  ktaHourlyRate?: number;
  /** Employment start date (YYYY-MM-DD); used for sick-leave waiting day rules. */
  employmentStartDate?: string;
  /** First day of any one jakso (YYYY-MM-DD) for PERIOD_2W / PERIOD_3W working time. */
  jaksoStartDate?: string;
  taxCard?: TaxCard;
  /** Fraction of gross, e.g. 0.013. Mutually exclusive with unionFeeFixedEur. */
  unionFeeRate?: number;
  unionFeeFixedEur?: number;
  /** Fringe benefits: raise taxable pay without being paid in cash. */
  fringeBenefits?: FringeBenefit[];
  /** Commuting deduction helper settings. */
  commute?: CommuteSettings;
  /** Milestones: experience steps, variable-hours review. */
  milestones?: MilestoneSettings;
  /** Time bank / pekkaspäivät ledger, hours (+ earned, − used). */
  timeBank?: TimeBankEntry[];
  /** Pay from other jobs by payment month ('YYYY-MM' → €), for the työssäoloehto tracker. */
  otherPayByMonth?: Record<string, number>;
}

export interface CommuteSettings {
  kmOneWay: number;
  /** Cheapest one-way public transport price, €. */
  publicTransportTripEur?: number;
  /** Another ground for the car on every trip (no public transport, 3 km walk, 2 h waiting). */
  carAlways?: boolean;
}

export interface MilestoneSettings {
  /** Date (YYYY-MM-DD) on which the next experience year (kokemusvuosi) is reached. */
  experienceNextYearDate?: string;
  /** Minimum weekly hours in a variable-hours contract (vaihteleva työaika). */
  contractMinWeeklyHours?: number;
  /** Last time the employer reviewed the agreed hours (YYYY-MM-DD). */
  lastHoursReviewDate?: string;
}

export interface TimeBankEntry {
  id: string;
  date: string;
  hours: number;
  note?: string;
}

export type CalendarEntryType =
  | 'WORK_SHIFT'
  | 'SICK_LEAVE'
  | 'ANNUAL_LEAVE'
  | 'PAID_ABSENCE'
  | 'UNPAID_LEAVE';

export interface EntryAllowances {
  /** Kilometres driven with an own car on work trips. */
  km?: number;
  /** Daily allowance (päiväraha): over 6 h (PARTIAL) or over 10 h (FULL). */
  perDiem?: 'PARTIAL' | 'FULL';
  /** Meal allowances (ateriakorvaus) when no per diem is paid: 0, 1 or 2. */
  meals?: number;
}

export type FringeBenefitKind = 'LUNCH' | 'PHONE' | 'BIKE' | 'OTHER';

/** A fringe benefit (luontoisetu): taxable value, not paid in cash. */
export interface FringeBenefit {
  kind: FringeBenefitKind;
  /** Taxable value per month, EUR (e.g. phone 20). */
  monthlyValue: number;
}

export type BreakPlacement = 'AUTO' | 'START' | 'MIDDLE' | 'END' | 'AT';
export type AbsencePlanning = 'PLANNED' | 'UNPLANNED';

/**
 * Calendar entries are not tied to a profile: Kilahti is single-profile (the UI has
 * one active profile and no profile switcher), so every entry belongs to it.
 */
export interface CalendarEntry {
  id: string;
  /** The profile (person) the entry belongs to. Older data without it belongs to the active profile. */
  profileId?: string;
  date: string; // YYYY-MM-DD (Europe/Helsinki)
  type: CalendarEntryType;
  /** ISO 8601 with offset, e.g. 2026-03-28T22:00:00+02:00. Required for WORK_SHIFT. */
  startIso?: string;
  endIso?: string;
  /**
   * Roster (suunniteltu) times, when they differ from what was worked: then
   * `startIso` / `endIso` are the actual (toteuma) times, which are paid.
   */
  plannedStartIso?: string;
  plannedEndIso?: string;
  unpaidBreakMinutes?: number;
  /**
   * Where the unpaid break lies in the shift. Omitted or 'AUTO': outside bonus
   * windows where the shift allows it (the most common payroll practice).
   * 'START' / 'MIDDLE' / 'END': `unpaidBreakMinutes` at that point of the shift.
   * 'AT': from `breakStartTime`.
   */
  breakPlacement?: BreakPlacement;
  /** 'HH:mm' local start of the break, for breakPlacement 'AT'. */
  breakStartTime?: string;
  /**
   * For absences in jaksotyö: whether the absence was known when the roster was
   * made (PLANNED, e.g. annual leave) or came after it (UNPLANNED, e.g. sick
   * leave). Decides how the jakso's overtime threshold is reduced. Default:
   * UNPLANNED for SICK_LEAVE, PLANNED for other absences.
   */
  absencePlanning?: AbsencePlanning;
  /** Tax-free travel reimbursements for the day, paid with the wage. */
  allowances?: EntryAllowances;
  /** For SICK_LEAVE / ANNUAL_LEAVE / PAID_ABSENCE (e.g. 7.5h). */
  paidHoursOverride?: number;
  notes?: string;
}

// ---------------------------------------------------------------------------
// TES schema (the Zod schema in ./tes/schema.ts must infer to these shapes)
// ---------------------------------------------------------------------------

export interface PayTableTier {
  minYears: number;
  ratesByRegion: Record<string, number>;
}

export interface JobTitle {
  id: string;
  fi: string;
  en: string;
  sv?: string;
}

export interface VaativuustasoConfig {
  id: string;
  label: LocalizedText;
  jobTitles: JobTitle[];
  unit: EmploymentType;
  tiers: PayTableTier[];
}

export interface BonusRule {
  id: string;
  /** i18n key, e.g. 'bonus.evening' */
  nameKey: string;
  /** 1 (Mon) .. 7 (Sun) */
  daysOfWeek: number[];
  startTime: string; // 'HH:mm'
  endTime: string; // 'HH:mm', '24:00' allowed; if end <= start the window wraps past midnight
  type: 'FIXED_EUR' | 'PERCENTAGE';
  /** FIXED_EUR: EUR/h. PERCENTAGE: fraction of base hourly rate (0.15 = 15 %). */
  valueByRegion: Record<string, number>;
  /** Rule also applies on Finnish public holidays regardless of daysOfWeek. */
  appliesOnPublicHoliday: boolean;
  /** Rule never applies on public holidays even if the weekday matches. */
  excludeOnPublicHoliday?: boolean;
  /**
   * The bonus is part of the hourly pay that overtime premiums are computed on
   * (korotusosan laskentaperuste). Default false: overtime premiums are computed
   * on the base hourly rate only (Työaikalaki 872/2019 § 17), unless the TES says
   * otherwise. Sunday pay never enters the overtime base.
   */
  includeInOvertimeBase?: boolean;
}

export interface OvertimeRules {
  dailyThresholdHours: number; // e.g. 8
  dailyFirstTierHours: number; // e.g. 2 hours at +50 %
  dailyFirstTierMultiplier: number; // 0.5
  dailySecondTierMultiplier: number; // 1.0
  weeklyThresholdHours: number; // e.g. 40 or 37.5
  weeklyMultiplier: number; // 0.5
  /** Period-based (jaksotyö) thresholds; used when workingTimeModel is PERIOD_*. */
  period2wThresholdHours?: number; // e.g. 80
  period3wThresholdHours?: number; // e.g. 120
  /** Hours at the first-tier multiplier for both period lengths (legacy; prefer the two below). */
  periodFirstTierHours?: number;
  /** First-tier hours in a 2-week jakso; statutory default 12 (Työaikalaki § 20). */
  period2wFirstTierHours?: number;
  /** First-tier hours in a 3-week jakso; statutory default 18 (Työaikalaki § 20). */
  period3wFirstTierHours?: number;
  periodFirstTierMultiplier?: number; // 0.5
  periodSecondTierMultiplier?: number; // 1.0
  /**
   * Keskeytynyt jakso: hours a PLANNED absence (known when the roster was made)
   * takes off the jakso's overtime threshold per absent weekday (Mon–Fri, public
   * holidays excluded). Default: standardWeeklyHours / 5. An UNPLANNED absence
   * takes off the hours that were rostered for that day.
   */
  periodPlannedAbsenceHoursPerWeekday?: number;
}

export interface SickLeaveRules {
  /** Days of full pay by length of employment (months). Sorted ascending by minMonths. */
  fullPayDaysByEmploymentMonths: Array<{ minMonths: number; days: number }>;
  /** If employment < this many months, the first sick day is unpaid (karenssipäivä). */
  waitingDayIfEmploymentUnderMonths: number;
}

export interface TesSchema {
  id: string;
  name: LocalizedText;
  union: string;
  industry?: string;
  validFrom: string; // YYYY-MM-DD
  validTo: string; // YYYY-MM-DD
  /** Disclaimer about source / accuracy of the figures. */
  sourceNote?: string;
  standardWeeklyHours: number;
  monthlyToHourlyDivisor: number;
  sundayMultiplier: number; // usually 1.0 (+100 %)
  regions: Region[];
  vaativuustasot: VaativuustasoConfig[];
  bonusRules: BonusRule[];
  overtime: OvertimeRules;
  sickLeave?: SickLeaveRules;
  /** Holiday bonus (lomaraha) as fraction of holiday pay; usually 0.5. */
  lomarahaRate?: number;
  /**
   * How complete the data is. Omitted: read from the TES text. 'partial': some pay
   * elements the TES has (e.g. shift supplements) are not modelled, or the pay table
   * comes from a secondary source. 'estimated': figures are estimates or out of date.
   */
  dataQuality?: TesDataQuality;
  /** Working time model most employees under this TES have (jaksotyö agreements). */
  defaultWorkingTimeModel?: WorkingTimeModel;
  /**
   * Other pay tables of the same TES with their own validity, e.g. the table
   * before or after a pay rise. `vaativuustasot` above is the table for any date
   * not covered here. Slices must not overlap.
   */
  payTables?: PayTableSlice[];
  /**
   * The TES pays arkipyhäkorvaus (pay for a public holiday on a weekday that
   * shortens the week). Omitted: unknown, shown as something to check.
   */
  midweekHolidayCompensation?: boolean;
}

export interface PayTableSlice {
  validFrom: string; // YYYY-MM-DD
  validTo: string; // YYYY-MM-DD inclusive
  /** Same ids as the main table; a vaativuustaso missing here uses the main one. */
  vaativuustasot: VaativuustasoConfig[];
}

export type TesDataQuality = 'partial' | 'estimated';

// ---------------------------------------------------------------------------
// Engine intermediate + output types
// ---------------------------------------------------------------------------

export interface ResolvedBaseRate {
  unit: EmploymentType;
  /** TES minimum before personal modifiers. EUR/h or EUR/month. */
  tesMinimum: number | null;
  /** Rate after override + personal/responsibility bonus. EUR/h or EUR/month. */
  effectiveRate: number;
  /** Effective hourly rate (monthly / divisor for MONTHLY). */
  hourlyRate: number;
  source: 'TES' | 'OVERRIDE';
  vaativuustasoId?: string;
  tierMinYears?: number;
}

/** A minute-accurate slice of a shift that lies within a single local calendar day. */
export interface ShiftSegment {
  entryId: string;
  /** ISO start/end (with offset) of the segment, absolute instants. */
  startIso: string;
  endIso: string;
  /** Local date in Europe/Helsinki, YYYY-MM-DD. */
  localDate: string;
  /** 1 (Mon) .. 7 (Sun) */
  isoWeekday: number;
  isPublicHoliday: boolean;
  /** Real elapsed minutes (DST-aware), after the break deduction. */
  minutes: number;
  /** The part of an explicitly placed break inside this segment, if any. */
  breakStartIso?: string;
  breakEndIso?: string;
}

export interface BonusAllocation {
  ruleId: string;
  nameKey: string;
  entryId: string;
  localDate: string;
  minutes: number;
  amount: number; // EUR
}

export interface OvertimeResult {
  /** Minutes at the first-tier (+50 %) multiplier. */
  tier50Minutes: number;
  /** Minutes at the second-tier (+100 %) multiplier. */
  tier100Minutes: number;
  /** Per-day/week/period breakdown for explanations. */
  details: Array<{
    kind: 'DAILY' | 'WEEKLY' | 'PERIOD';
    key: string; // date, ISO week 'YYYY-Www', or period start date
    tier50Minutes: number;
    tier100Minutes: number;
  }>;
}

export type PayslipLineCategory =
  | 'BASE'
  | 'SICK'
  | 'HOLIDAY'
  | 'HOLIDAY_BONUS'
  | 'PAID_ABSENCE'
  | 'BONUS'
  | 'SUNDAY'
  | 'OVERTIME'
  | 'PERSONAL'
  | 'REIMBURSEMENT'
  | 'BENEFIT';

export interface PayslipLine {
  /** Stable machine key, e.g. 'base', 'bonus.evening', 'overtime.50'. */
  key: string;
  /** i18n key for the label. */
  labelKey: string;
  category: PayslipLineCategory;
  quantity?: number; // hours, days, etc.
  unit?: 'h' | 'd' | 'month' | 'km';
  rate?: number; // EUR per unit
  amount: number; // EUR
}

export interface DeductionLine {
  key: 'withholding' | 'tyel' | 'unemployment' | 'union';
  labelKey: string;
  rate?: number;
  amount: number;
}

export interface Payslip {
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD inclusive
  baseRate: ResolvedBaseRate;
  lines: PayslipLine[];
  grossPay: number;
  /** Tax-free reimbursements (km, per diem, meals): paid on top of net pay. */
  reimbursements?: PayslipLine[];
  /** Fringe benefits: taxable value, not paid in cash. */
  benefits?: PayslipLine[];
  /** grossPay + benefits: the base for withholding and contributions. */
  taxableGross?: number;
  /** Present only when deductions were requested/possible. */
  deductions?: DeductionLine[];
  totalDeductions?: number;
  /** Cash paid: gross - deductions + reimbursements. */
  netPay?: number;
  workedMinutes: number;
  warnings: Array<{ code: string; messageKey: string; entryId?: string; date?: string }>;
}

export interface EmployerPayslipLine {
  key: string; // matches PayslipLine.key or a custom key
  label?: string;
  amount: number;
  quantity?: number;
}

export interface VerificationRow {
  key: string;
  labelKey?: string;
  label?: string;
  calculated: number | null;
  employer: number | null;
  difference: number; // employer - calculated
  status: 'OK' | 'UNDERPAID' | 'OVERPAID' | 'MISSING_ON_PAYSLIP' | 'NOT_CALCULATED';
}

export interface VerificationResult {
  rows: VerificationRow[];
  toleranceEur: number;
  totalDifference: number;
  hasDiscrepancies: boolean;
}

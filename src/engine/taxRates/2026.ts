import type { AgeGroup } from '../types';

/**
 * Yearly employee-side statutory social insurance contribution rates.
 * Rates are fractions (0.073 = 7.30 %).
 */
export interface YearlyTaxRates {
  year: number;
  /** Employee TyEL (earnings-related pension) contribution by age group. */
  tyelEmployee: Record<AgeGroup, number>;
  /** Employee unemployment insurance contribution by age group. */
  unemploymentEmployee: Record<AgeGroup, number>;
}

/**
 * 2026 employee contribution rates (verified 2026-12).
 *
 * Sources:
 * - vero.fi, "Social insurance contributions" (2026): employee TyEL 7.30 % both
 *   for under-53/63+ and 53–62 (the age-dependent higher rate no longer exists);
 *   employee unemployment insurance 0.89 % for employees aged 18–64.
 *   https://vero.fi/en/businesses-and-corporations/taxes-and-charges/being-an-employer/social-insurance-contributions/
 * - Veronmaksajat, "Työttömyysvakuutusmaksu 2026": 0.89 %, collected only from
 *   employees aged 18–64 (not under 18 or 65+).
 *   https://www.veronmaksajat.fi/neuvot/henkiloverotus/tyo-elake-ja-etuudet/ansiotulojen-verot-ja-maksut/2026/tyottomyysvakuutusmaksu-2026/
 * - Valtioneuvosto, "Työeläkevakuutusmaksut vuodelle 2026 on vahvistettu".
 *
 * Age-group mapping (AgeGroup is coarse, so we approximate):
 * - UNDER_18: TyEL is applied (TyEL is due from the start of the month after
 *   the 17th birthday; we assume a 17-year-old, the typical working minor).
 *   Unemployment insurance 0 %.
 * - 65_PLUS: TyEL is applied (TyEL is due until age 68–70 depending on birth
 *   year); unemployment insurance 0 %.
 */
export const TAX_RATES_2026: YearlyTaxRates = {
  year: 2026,
  tyelEmployee: {
    UNDER_18: 0.073,
    '18_TO_64': 0.073,
    '65_PLUS': 0.073,
  },
  unemploymentEmployee: {
    UNDER_18: 0,
    '18_TO_64': 0.0089,
    '65_PLUS': 0,
  },
};

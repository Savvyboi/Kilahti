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
  /**
   * TyEL lower earnings limit (EUR per calendar month): below it the employer has
   * no TyEL insurance obligation, so no employee contribution is withheld.
   */
  tyelMonthlyThreshold: number;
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
 * - Ilmarinen, "Sosiaalivakuutusmaksut ja rajamäärät 2026 / 2025": TyEL lower
 *   limit 71.72 EUR/month in 2026.
 *   https://www.ilmarinen.fi/media_global/sosiaalivakuutusmaksut--rajamaarat-2026--2025.pdf
 *
 * Age-group mapping (TyEL is due from the start of the month after the 17th
 * birthday until the TyEL upper age: 68, 69 for those born 1958–1961, 70 for
 * those born 1962 or later; Varma 2025-12):
 * - UNDER_17: no TyEL, no unemployment insurance.
 * - UNDER_18 (aged 17): TyEL, no unemployment insurance.
 * - 65_PLUS (65 up to the TyEL upper age): TyEL, no unemployment insurance.
 * - OVER_TYEL_AGE: neither.
 */
export const TAX_RATES_2026: YearlyTaxRates = {
  year: 2026,
  tyelEmployee: {
    UNDER_17: 0,
    UNDER_18: 0.073,
    '18_TO_64': 0.073,
    '65_PLUS': 0.073,
    OVER_TYEL_AGE: 0,
  },
  unemploymentEmployee: {
    UNDER_17: 0,
    UNDER_18: 0,
    '18_TO_64': 0.0089,
    '65_PLUS': 0,
    OVER_TYEL_AGE: 0,
  },
  tyelMonthlyThreshold: 71.72,
};

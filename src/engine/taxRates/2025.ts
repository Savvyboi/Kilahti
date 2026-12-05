import type { YearlyTaxRates } from './2026';

/**
 * 2025 employee contribution rates.
 *
 * Source: Ilmarinen, "Sosiaalivakuutusmaksut ja rajamäärät 2026 / 2025"
 * https://www.ilmarinen.fi/media_global/sosiaalivakuutusmaksut--rajamaarat-2026--2025.pdf
 * - TyEL employee 7.15 % (ages 17–52 and 63–67) and 8.65 % (ages 53–62). AgeGroup
 *   has no 53–62 band, so 7.15 % is used for 18_TO_64: a 53–62-year-old's TyEL is
 *   1.5 points too low for 2025.
 * - Unemployment insurance employee 0.59 % (18–64).
 * - TyEL lower limit 70.08 EUR/month.
 */
export const TAX_RATES_2025: YearlyTaxRates = {
  year: 2025,
  tyelEmployee: {
    UNDER_17: 0,
    UNDER_18: 0.0715,
    '18_TO_64': 0.0715,
    '65_PLUS': 0.0715,
    OVER_TYEL_AGE: 0,
  },
  unemploymentEmployee: {
    UNDER_17: 0,
    UNDER_18: 0,
    '18_TO_64': 0.0059,
    '65_PLUS': 0,
    OVER_TYEL_AGE: 0,
  },
  tyelMonthlyThreshold: 70.08,
};

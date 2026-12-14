import type { YearlyTaxRates } from './2026';

/**
 * 2027 employee contribution rates.
 *
 * Sources (see docs/data-sources.md §5):
 * - TyEL employee 7.30 % (unchanged), Vero decision / TELA.
 * - Unemployment insurance employee 0.74 % for ages 18–64 (HE 187/2026, Vero);
 *   a TyEL-insured partial owner (osaomistaja) pays 0.35 % (not modelled: Kilahti
 *   is for employees).
 * - TyEL lower limit 74.27 EUR/month (Varma, "Sosiaalivakuutusmaksut ja rajamäärät
 *   2027/2026"; Ilmarinen, "Employer's social security contributions"; checked
 *   2026-12-14).
 * Päivärahamaksu and sairaanhoitomaksu are already included in the tax card %,
 * so they are intentionally not modelled as separate deductions.
 */
export const TAX_RATES_2027: YearlyTaxRates = {
  year: 2027,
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
    '18_TO_64': 0.0074,
    '65_PLUS': 0,
    OVER_TYEL_AGE: 0,
  },
  tyelMonthlyThreshold: 74.27,
};

import type { YearlyTaxRates } from './2026';

/**
 * 2027 employee contribution rates.
 *
 * Sources (see docs/data-sources.md §5):
 * - TyEL employee 7.30 % (unchanged), Vero decision / TELA.
 * - Unemployment insurance employee 0.74 % for ages 18–64 (HE 187/2026, Vero).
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
  // The 2027 lower limit was not yet confirmed when this was written; the 2026
  // figure is used (it is index-linked and moves by about 2 % a year).
  tyelMonthlyThreshold: 71.72,
};

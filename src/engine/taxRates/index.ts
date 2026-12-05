import { TAX_RATES_2025 } from './2025';
import { TAX_RATES_2026, type YearlyTaxRates } from './2026';
import { TAX_RATES_2027 } from './2027';

export type { YearlyTaxRates } from './2026';
export { TAX_RATES_2025 } from './2025';
export { TAX_RATES_2026 } from './2026';
export { TAX_RATES_2027 } from './2027';

const RATES_BY_YEAR: Record<number, YearlyTaxRates> = {
  2025: TAX_RATES_2025,
  2026: TAX_RATES_2026,
  2027: TAX_RATES_2027,
};

const KNOWN_YEARS = Object.keys(RATES_BY_YEAR)
  .map(Number)
  .sort((a, b) => a - b);

/**
 * Returns the statutory employee rates for `year`. Unknown years fall back to
 * the latest known year that is <= `year`, or the earliest known year if
 * `year` precedes all of them (i.e. effectively the closest known year).
 */
export function getTaxRates(year: number): YearlyTaxRates {
  const exact = RATES_BY_YEAR[year];
  if (exact) return exact;
  const earlier = KNOWN_YEARS.filter((y) => y <= year);
  const pick = earlier.length > 0 ? earlier[earlier.length - 1] : KNOWN_YEARS[0];
  return RATES_BY_YEAR[pick];
}

/** Whether `year` has its own rate table (otherwise `getTaxRates` falls back). */
export function hasTaxRates(year: number): boolean {
  return RATES_BY_YEAR[year] !== undefined;
}

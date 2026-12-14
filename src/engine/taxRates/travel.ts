/**
 * Tax-free travel allowances (verovapaat matkakustannusten korvaukset) by year.
 *
 * Sources: Verohallinnon päätös verovapaista matkakustannusten korvauksista
 * vuonna 2026 and vuonna 2027 (vero.fi, checked 2026-12-14):
 * - 2026: own car 0.55 €/km, osapäiväraha 25 €, kokopäiväraha 54 €, ateriakorvaus 13.50 €.
 * - 2027: own car 0.58 €/km, osapäiväraha 25 €, kokopäiväraha 55 €, ateriakorvaus 13.75 €.
 */
export interface TravelAllowances {
  year: number;
  kmRate: number;
  partialPerDiem: number;
  fullPerDiem: number;
  mealAllowance: number;
}

const BY_YEAR: Record<number, TravelAllowances> = {
  2026: { year: 2026, kmRate: 0.55, partialPerDiem: 25, fullPerDiem: 54, mealAllowance: 13.5 },
  2027: { year: 2027, kmRate: 0.58, partialPerDiem: 25, fullPerDiem: 55, mealAllowance: 13.75 },
};

/** Allowances for `year`, or the nearest known year. */
export function getTravelAllowances(year: number): TravelAllowances {
  if (BY_YEAR[year]) return BY_YEAR[year];
  const years = Object.keys(BY_YEAR).map(Number).sort((a, b) => a - b);
  const pick = years.filter((y) => y <= year).pop() ?? years[0];
  return BY_YEAR[pick];
}

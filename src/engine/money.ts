import Decimal from 'decimal.js';

/** Configured Decimal clone for currency math. Never use raw float math for money. */
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = InstanceType<typeof D>;

export function dec(v: number | string | Dec): Dec {
  return new D(v);
}

/** Round to cents (half-up) and return a JS number. */
export function toEur(v: Dec | number): number {
  return new D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

/** Sum EUR amounts precisely. */
export function sumEur(values: Array<number | Dec>): number {
  return toEur(values.reduce<Dec>((acc, v) => acc.plus(v), new D(0)));
}

/** amount = rate (EUR/h) * minutes / 60, rounded to cents. */
export function rateTimesMinutes(ratePerHour: number | Dec, minutes: number): number {
  return toEur(new D(ratePerHour).times(minutes).div(60));
}

export function minutesToHours(minutes: number): number {
  return new D(minutes).div(60).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

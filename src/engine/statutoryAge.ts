/**
 * Age limits of the employee's statutory contributions, by payment date.
 * PURE TypeScript.
 *
 * Both contributions follow the date the pay is paid (maksupäivä), not the date
 * the work was done.
 *
 * - TyEL (earnings-related pension): due from the start of the month after the
 *   17th birthday until the end of the month in which the employee reaches the
 *   TyEL upper age: 68 for those born in 1957 or earlier, 69 for 1958–1961 and
 *   70 for 1962 or later (TyEL 395/2006 § 4; Varma, Ilmarinen).
 * - Unemployment insurance: "The payment obligation starts at the beginning of
 *   the month following the employee's 18th birthday" and "ends at the beginning
 *   of the month following the employee's 65th birthday" (Työllisyysrahasto,
 *   rule for salaries paid from 1 August 2022).
 */
import { isValidIsoDate } from './isoDate';
import type { AgeGroup } from './types';

/** TyEL upper age by year of birth. */
export function tyelUpperAge(birthYear: number): number {
  if (birthYear <= 1957) return 68;
  if (birthYear <= 1961) return 69;
  return 70;
}

/** Month index (year * 12 + month0) of a YYYY-MM-DD date. */
function monthIndex(date: string): number {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}

/** First month index in which the age-`age` birthday has passed for a whole month: the month after the birthday. */
function monthAfterBirthday(birthDate: string, age: number): number {
  return monthIndex(birthDate) + age * 12 + 1;
}

export interface StatutoryCoverage {
  tyel: boolean;
  unemployment: boolean;
}

/** Which employee contributions are due on pay paid on `paymentDate`. */
export function statutoryCoverage(birthDate: string, paymentDate: string): StatutoryCoverage {
  if (!isValidIsoDate(birthDate)) throw new Error(`Invalid birthDate: "${birthDate}"`);
  if (!isValidIsoDate(paymentDate)) throw new Error(`Invalid paymentDate: "${paymentDate}"`);
  const m = monthIndex(paymentDate);
  const birthYear = Number(birthDate.slice(0, 4));
  const tyel = m >= monthAfterBirthday(birthDate, 17) && m < monthAfterBirthday(birthDate, tyelUpperAge(birthYear));
  const unemployment = m >= monthAfterBirthday(birthDate, 18) && m < monthAfterBirthday(birthDate, 65);
  return { tyel, unemployment };
}

/**
 * The AgeGroup whose rates apply on `paymentDate` for someone born on `birthDate`.
 * The groups match the rate tables in ./taxRates (see `AgeGroup`).
 */
export function ageGroupOn(birthDate: string, paymentDate: string): AgeGroup {
  const { tyel, unemployment } = statutoryCoverage(birthDate, paymentDate);
  if (unemployment) return '18_TO_64';
  const young = monthIndex(paymentDate) < monthAfterBirthday(birthDate, 18);
  if (young) return tyel ? 'UNDER_18' : 'UNDER_17';
  return tyel ? '65_PLUS' : 'OVER_TYEL_AGE';
}

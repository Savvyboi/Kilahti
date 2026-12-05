/**
 * Finnish public holidays (pyhäpäivät) and eves (aatot).
 * Pure TypeScript; date strings are YYYY-MM-DD local dates (Europe/Helsinki).
 * All arithmetic is done on UTC calendar dates so the host time zone never matters.
 */

export interface PublicHoliday {
  /** YYYY-MM-DD */
  date: string;
  id: string;
  /** i18n key, 'holiday.<id>' */
  nameKey: string;
}

const DAY_MS = 86_400_000;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function utcDate(year: number, month: number, day: number): Date {
  const d = new Date(Date.UTC(2000, month - 1, day));
  d.setUTCFullYear(year); // keeps years < 100 correct
  return d;
}

function fmt(d: Date): string {
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

/** Easter Sunday via the anonymous Gregorian algorithm (Meeus/Jones/Butcher). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utcDate(year, month, day);
}

/** First Saturday on or after the given date. */
function saturdayOnOrAfter(d: Date): Date {
  const dow = d.getUTCDay(); // 0 = Sun .. 6 = Sat
  return addDays(d, (6 - dow + 7) % 7);
}

function mk(date: Date, id: string): PublicHoliday {
  return { date: fmt(date), id, nameKey: `holiday.${id}` };
}

function byDate(a: PublicHoliday, b: PublicHoliday): number {
  return a.date.localeCompare(b.date);
}

function midsummerDay(year: number): Date {
  return saturdayOnOrAfter(utcDate(year, 6, 20));
}

export function getFinnishPublicHolidays(year: number): PublicHoliday[] {
  const easter = easterSunday(year);
  return [
    mk(utcDate(year, 1, 1), 'newYear'),
    mk(utcDate(year, 1, 6), 'epiphany'),
    mk(addDays(easter, -2), 'goodFriday'),
    mk(easter, 'easterSunday'),
    mk(addDays(easter, 1), 'easterMonday'),
    mk(utcDate(year, 5, 1), 'mayDay'),
    mk(addDays(easter, 39), 'ascension'),
    mk(addDays(easter, 49), 'pentecost'),
    mk(midsummerDay(year), 'midsummerDay'),
    mk(saturdayOnOrAfter(utcDate(year, 10, 31)), 'allSaints'),
    mk(utcDate(year, 12, 6), 'independenceDay'),
    mk(utcDate(year, 12, 25), 'christmasDay'),
    mk(utcDate(year, 12, 26), 'stStephensDay'),
  ].sort(byDate);
}

/** Eves (aatot). These are NOT public holidays; TES rules may treat them specially. */
export function getFinnishEves(year: number): PublicHoliday[] {
  const easter = easterSunday(year);
  return [
    mk(addDays(easter, -1), 'easterSaturday'),
    mk(addDays(midsummerDay(year), -1), 'midsummerEve'),
    mk(utcDate(year, 12, 24), 'christmasEve'),
    mk(utcDate(year, 12, 31), 'newYearsEve'),
  ].sort(byDate);
}

const holidayCache = new Map<number, Set<string>>();

/** True if the YYYY-MM-DD local date is a Finnish public holiday. Cached per year. */
export function isFinnishPublicHoliday(date: string): boolean {
  const year = Number(date.slice(0, 4));
  if (!Number.isInteger(year)) return false;
  let set = holidayCache.get(year);
  if (!set) {
    set = new Set(getFinnishPublicHolidays(year).map((h) => h.date));
    holidayCache.set(year, set);
  }
  return set.has(date);
}

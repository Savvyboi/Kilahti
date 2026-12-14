/**
 * Number / date formatting for the UI. Finnish and Finland Swedish use comma
 * decimals and "16.11.2026" dates; English uses "16 Nov 2026".
 */
import type { UiLocale } from '../../store/useAppStore';

const INTL: Record<UiLocale, string> = { fi: 'fi-FI', sv: 'sv-FI', en: 'en-GB' };

/** BCP 47 tag for Intl formatters. */
export const intlLocale = (locale: UiLocale): string => INTL[locale];

/** Finnish and Finland Swedish share the "Nordic" style: comma decimals, d.m.yyyy dates. */
export const isNordic = (locale: UiLocale): boolean => locale !== 'en';

const nf = (locale: UiLocale, min: number, max: number) =>
  new Intl.NumberFormat(intlLocale(locale), {
    minimumFractionDigits: min,
    maximumFractionDigits: max,
    useGrouping: true,
  });

/** "1 234,56" (fi) / "1,234.56" (en). No currency sign. Minus sign is ASCII '-'. */
export function fmtMoney(n: number, locale: UiLocale): string {
  return nf(locale, 2, 2).format(n).replace(/−/g, '-').replace(/ /g, ' ');
}

/** "+12,30" / "-0,50" / "0,00". */
export function fmtMoneySigned(n: number, locale: UiLocale): string {
  const s = fmtMoney(Math.abs(n), locale);
  if (Math.abs(n) < 0.005) return s;
  return (n > 0 ? '+' : '-') + s;
}

/** Hours with up to 2 decimals: "7,5". */
export function fmtHours(n: number, locale: UiLocale): string {
  return nf(locale, 0, 2).format(n).replace(/−/g, '-');
}

export function minutesToHours(min: number): number {
  return Math.round((min / 60) * 100) / 100;
}

/** Parse a user-typed decimal ("12,5", "1 234.50"). Returns null if empty/invalid. */
export function parseDecimal(input: string): number | null {
  const s = input.replace(/[\s  €%]/g, '').replace(',', '.');
  if (s === '' || s === '-' ) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const EN_MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "16.11." (fi) / "16 Nov" (en) */
export function fmtDayMonth(date: string, locale: UiLocale): string {
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  return isNordic(locale) ? `${d}.${m}.` : `${d} ${EN_MONTHS_SHORT[m - 1]}`;
}

/** "16.11.2026" / "16 Nov 2026" */
export function fmtDate(date: string, locale: UiLocale): string {
  const y = date.slice(0, 4);
  return isNordic(locale) ? `${fmtDayMonth(date, locale)}${y}` : `${fmtDayMonth(date, locale)} ${y}`;
}

/** "16.–29.11.2026" / "16–29 Nov 2026"; handles month/year crossings. */
export function fmtRange(start: string, end: string, locale: UiLocale): string {
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  if (isNordic(locale)) {
    if (sy !== ey) return `${sd}.${sm}.${sy}–${ed}.${em}.${ey}`;
    if (sm !== em) return `${sd}.${sm}.–${ed}.${em}.${ey}`;
    return `${sd}.–${ed}.${em}.${ey}`;
  }
  if (sy !== ey) return `${sd} ${EN_MONTHS_SHORT[sm - 1]} ${sy} – ${ed} ${EN_MONTHS_SHORT[em - 1]} ${ey}`;
  if (sm !== em) return `${sd} ${EN_MONTHS_SHORT[sm - 1]} – ${ed} ${EN_MONTHS_SHORT[em - 1]} ${ey}`;
  return `${sd}–${ed} ${EN_MONTHS_SHORT[em - 1]} ${ey}`;
}

/** Same as fmtRange without the year: "16.–29.11." / "16–29 Nov". */
export function fmtRangeShort(start: string, end: string, locale: UiLocale): string {
  return fmtRange(start, end, locale).replace(/\s?\d{4}$/, '').replace(/\.\d{4}–/, '.–').replace(/,?\s+\d{4}(\s*–)/, '$1');
}

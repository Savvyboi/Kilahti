/**
 * Pay period (palkkajakso) configuration and resolution. Pure; no React.
 */
import { addDays, daysInMonth, diffDays } from './time';

export type PayPeriodConfig = (
  | { kind: 'MONTH' }
  | { kind: 'HALF_MONTH' }
  /** Two-week periods; `anchor` is the first day of any one period (YYYY-MM-DD). */
  | { kind: 'TWO_WEEKS'; anchor: string }
) & {
  /**
   * Payday (maksupäivä) as days after the period's last day; 0 or omitted: the
   * last day itself. Statutory rates and the tax year follow the payday.
   */
  paydayOffsetDays?: number;
};

export const MAX_PAYDAY_OFFSET_DAYS = 60;

/** The payday of a pay period. */
export function paymentDateFor(range: DateRange, config: PayPeriodConfig): string {
  return addDays(range.end, config.paydayOffsetDays ?? 0);
}

export const DEFAULT_PAY_PERIOD: PayPeriodConfig = { kind: 'TWO_WEEKS', anchor: '2026-01-05' };

export interface DateRange {
  /** YYYY-MM-DD inclusive */
  start: string;
  /** YYYY-MM-DD inclusive */
  end: string;
}

/** The pay period containing `date`. */
export function periodFor(date: string, config: PayPeriodConfig): DateRange {
  const month = date.slice(0, 7);
  const last = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
  switch (config.kind) {
    case 'MONTH':
      return { start: `${month}-01`, end: last };
    case 'HALF_MONTH':
      return Number(date.slice(8, 10)) <= 15
        ? { start: `${month}-01`, end: `${month}-15` }
        : { start: `${month}-16`, end: last };
    case 'TWO_WEEKS': {
      const offset = ((diffDays(config.anchor, date) % 14) + 14) % 14;
      const start = addDays(date, -offset);
      return { start, end: addDays(start, 13) };
    }
  }
}

export function previousPeriod(range: DateRange, config: PayPeriodConfig): DateRange {
  return periodFor(addDays(range.start, -1), config);
}

export function nextPeriod(range: DateRange, config: PayPeriodConfig): DateRange {
  return periodFor(addDays(range.end, 1), config);
}

export function inRange(date: string, range: DateRange): boolean {
  return date >= range.start && date <= range.end;
}

export function isPayPeriodConfig(v: unknown): v is PayPeriodConfig {
  if (!v || typeof v !== 'object') return false;
  const o = v as { kind?: unknown; anchor?: unknown; paydayOffsetDays?: unknown };
  if (
    o.paydayOffsetDays !== undefined &&
    !(Number.isInteger(o.paydayOffsetDays) && (o.paydayOffsetDays as number) >= 0 && (o.paydayOffsetDays as number) <= MAX_PAYDAY_OFFSET_DAYS)
  )
    return false;
  if (o.kind === 'MONTH' || o.kind === 'HALF_MONTH') return true;
  return o.kind === 'TWO_WEEKS' && typeof o.anchor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.anchor);
}

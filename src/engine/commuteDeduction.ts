/**
 * Commuting deduction helper (asunnon ja työpaikan väliset matkakulut) for
 * shift workers. PURE TypeScript; money via decimal.js.
 *
 * Sources (vero.fi, checked 2026-12-14):
 * - "Asunnon ja työpaikan väliset matkat": the deduction follows the cheapest
 *   means of transport. Own car only when e.g. a trip starts or ends between
 *   00:00 and 05:00, there is no public transport, walking totals 3 km one way,
 *   or waiting totals 2 h a day. Omavastuu 800 € (2026) and 900 € (2027); the
 *   deduction after it is at most 7 000 € (2026) and 7 800 € (2027).
 * - Verohallinnon päätös matkakuluvahennyksen määrästä vuodelta 2026
 *   (VH/5513/00.01.00/2026): own car 0.28 €/km.
 * The 2027 km rate is decided in late 2027; until then the 2026 rate is used
 * and `rates.kmRateEstimated` is true.
 */
import { dec, toEur } from './money';
import type { CalendarEntry } from './types';

export interface CommuteRates {
  year: number;
  carPerKm: number;
  omavastuu: number;
  maxDeduction: number;
  kmRateEstimated: boolean;
}

const RATES: Record<number, Omit<CommuteRates, 'kmRateEstimated'> & { kmRateEstimated?: boolean }> = {
  2026: { year: 2026, carPerKm: 0.28, omavastuu: 800, maxDeduction: 7000 },
  2027: { year: 2027, carPerKm: 0.28, omavastuu: 900, maxDeduction: 7800, kmRateEstimated: true },
};

export function getCommuteRates(year: number): CommuteRates {
  const known = Object.keys(RATES).map(Number).sort((a, b) => a - b);
  const pick = RATES[year] ? year : (known.filter((y) => y <= year).pop() ?? known[0]);
  const r = RATES[pick];
  return { ...r, year, kmRateEstimated: Boolean(r.kmRateEstimated) || pick !== year };
}

export interface CommuteInput {
  entries: CalendarEntry[];
  year: number;
  /** One-way distance home ↔ work, km. */
  kmOneWay: number;
  /** Cheapest public transport price of one one-way trip, €. Undefined: unknown. */
  publicTransportTripEur?: number;
  /** The user has another ground for the car on every trip (no public transport, 3 km walk, 2 h waiting). */
  carAlways?: boolean;
}

export interface CommuteResult {
  rates: CommuteRates;
  shifts: number;
  /** One-way trips that start or end between 00:00 and 05:00. */
  nightTrips: number;
  carTrips: number;
  publicTransportTrips: number;
  carCost: number;
  /** null when the ticket price is unknown and some trips need it. */
  publicTransportCost: number | null;
  total: number | null;
  deduction: number | null;
}

/** 'HH:mm' as written in the stored ISO string (Helsinki wall clock). */
const hhmm = (iso: string) => iso.slice(11, 16);
const isNight = (t: string) => t >= '00:00' && t <= '05:00';

export function commuteDeduction(input: CommuteInput): CommuteResult {
  const rates = getCommuteRates(input.year);
  const prefix = `${input.year}-`;
  const shifts = input.entries.filter((e) => e.type === 'WORK_SHIFT' && e.startIso && e.endIso && e.date.startsWith(prefix));
  let nightTrips = 0;
  let carTrips = 0;
  let ptTrips = 0;
  for (const s of shifts) {
    // To work: the trip ends around the shift start. Home: it starts at the shift end.
    for (const t of [hhmm(s.startIso!), hhmm(s.endIso!)]) {
      const night = isNight(t);
      if (night) nightTrips += 1;
      if (night || input.carAlways) carTrips += 1;
      else ptTrips += 1;
    }
  }
  const km = Math.max(0, input.kmOneWay);
  const carCost = toEur(dec(rates.carPerKm).times(km).times(carTrips));
  const pt = input.publicTransportTripEur;
  const publicTransportCost = ptTrips === 0 ? 0 : pt === undefined ? null : toEur(dec(pt).times(ptTrips));
  const total = publicTransportCost === null ? null : toEur(dec(carCost).plus(publicTransportCost));
  const deduction =
    total === null ? null : toEur(Math.min(rates.maxDeduction, Math.max(0, dec(total).minus(rates.omavastuu).toNumber())));
  return { rates, shifts: shifts.length, nightTrips, carTrips, publicTransportTrips: ptTrips, carCost, publicTransportCost, total, deduction };
}

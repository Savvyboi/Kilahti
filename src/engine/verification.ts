/**
 * Payslip verification & dispute helper (spec §6.4).
 * PURE TypeScript. All money math via decimal.js (./money.ts).
 *
 * Row matching:
 * - Calculated rows come from `calculated.lines` (earnings),
 *   `calculated.deductions` (keys 'withholding' | 'tyel' | 'unemployment' |
 *   'union') and the synthetic keys 'gross' and 'net'.
 * - Employer lines with the same key are summed.
 * - Synthetic 'gross' / 'net' rows are only produced when the employer
 *   payslip contains that key (users often only type in individual lines;
 *   a missing total on the user's input is not a payroll error).
 *
 * Status (difference is always employer - calculated):
 * - |difference| <= tolerance → OK
 * - Earnings rows ('gross', 'net', any PayslipLine): employer < calculated →
 *   UNDERPAID, employer > calculated → OVERPAID.
 * - Deduction rows are INVERTED: a larger employer deduction means the
 *   employee receives less money → UNDERPAID; a smaller one → OVERPAID.
 * - Calculated row (non-zero amount) without employer counterpart →
 *   MISSING_ON_PAYSLIP. A calculated amount within tolerance of 0 with no
 *   employer line is OK.
 * - Employer line without calculated counterpart → NOT_CALCULATED (also for
 *   employer 'net' when we could not calculate net pay, i.e. no tax card;
 *   that synthetic case does not count towards `hasDiscrepancies` and is not
 *   listed in the dispute message, see `isDiscrepancy`).
 *
 * totalDifference = employer net - calculated net when both exist, otherwise
 * employer gross - calculated gross when the employer gross exists, otherwise
 * the sum of differences of earnings rows that exist on both sides.
 */
import type {
  DeductionLine,
  EmployerPayslipLine,
  Payslip,
  VerificationResult,
  VerificationRow,
} from './types';
import { D, dec, toEur, type Dec } from './money';

export const DEFAULT_TOLERANCE_EUR = 0.05;

const DEDUCTION_KEYS: ReadonlySet<string> = new Set<DeductionLine['key']>([
  'withholding',
  'tyel',
  'unemployment',
  'union',
]);

export function isDeductionKey(key: string): boolean {
  return DEDUCTION_KEYS.has(key);
}

interface CalcEntry {
  key: string;
  labelKey?: string;
  amount: number;
  synthetic: boolean;
}

function statusFor(
  key: string,
  difference: Dec,
  tolerance: Dec,
): VerificationRow['status'] {
  if (difference.abs().lte(tolerance)) return 'OK';
  const employerLower = difference.isNegative();
  if (isDeductionKey(key)) return employerLower ? 'OVERPAID' : 'UNDERPAID';
  return employerLower ? 'UNDERPAID' : 'OVERPAID';
}

export function verifyPayslip(
  calculated: Payslip,
  employer: EmployerPayslipLine[],
  opts?: { toleranceEur?: number },
): VerificationResult {
  const toleranceEur = opts?.toleranceEur ?? DEFAULT_TOLERANCE_EUR;
  const tolerance = dec(toleranceEur);

  // Aggregate employer lines by key (preserving first-seen order).
  const employerByKey = new Map<string, { amount: Dec; label?: string }>();
  for (const line of employer) {
    const existing = employerByKey.get(line.key);
    if (existing) {
      existing.amount = existing.amount.plus(line.amount);
      existing.label ??= line.label;
    } else {
      employerByKey.set(line.key, { amount: dec(line.amount), label: line.label });
    }
  }

  // Aggregate calculated entries by key (preserving order).
  const calcByKey = new Map<string, CalcEntry>();
  const addCalc = (key: string, amount: number, labelKey: string | undefined, synthetic: boolean) => {
    const existing = calcByKey.get(key);
    if (existing) existing.amount = toEur(dec(existing.amount).plus(amount));
    else calcByKey.set(key, { key, labelKey, amount, synthetic });
  };
  for (const l of calculated.lines) addCalc(l.key, l.amount, l.labelKey, false);
  for (const l of [...(calculated.benefits ?? []), ...(calculated.reimbursements ?? [])]) addCalc(l.key, l.amount, l.labelKey, false);
  addCalc('gross', calculated.grossPay, 'payslip.gross', true);
  for (const d of calculated.deductions ?? []) addCalc(d.key, d.amount, d.labelKey, false);
  if (calculated.netPay !== undefined && calculated.netPay !== null) {
    addCalc('net', calculated.netPay, 'payslip.net', true);
  }

  const rows: VerificationRow[] = [];

  for (const c of calcByKey.values()) {
    const emp = employerByKey.get(c.key);
    if (!emp) {
      if (c.synthetic) continue;
      const difference = dec(0).minus(c.amount);
      rows.push({
        key: c.key,
        labelKey: c.labelKey,
        calculated: c.amount,
        employer: null,
        difference: toEur(difference),
        status: difference.abs().lte(tolerance) ? 'OK' : 'MISSING_ON_PAYSLIP',
      });
      continue;
    }
    const difference = emp.amount.minus(c.amount);
    const row: VerificationRow = {
      key: c.key,
      labelKey: c.labelKey,
      calculated: c.amount,
      employer: toEur(emp.amount),
      difference: toEur(difference),
      status: statusFor(c.key, difference, tolerance),
    };
    if (emp.label !== undefined) row.label = emp.label;
    rows.push(row);
  }

  for (const [key, emp] of employerByKey) {
    if (calcByKey.has(key)) continue;
    const row: VerificationRow = {
      key,
      calculated: null,
      employer: toEur(emp.amount),
      difference: toEur(emp.amount),
      status: 'NOT_CALCULATED',
    };
    if (emp.label !== undefined) row.label = emp.label;
    rows.push(row);
  }

  const totalDifference = computeTotalDifference(rows);
  const hasDiscrepancies = rows.some(isDiscrepancy);

  return { rows, toleranceEur, totalDifference, hasDiscrepancies };
}

const SYNTHETIC_KEYS: ReadonlySet<string> = new Set(['gross', 'net']);

/**
 * A row counts as a discrepancy when its status is not OK, except a synthetic
 * 'gross'/'net' row that is NOT_CALCULATED (e.g. employer net present but we
 * have no tax card): that is informational, not a payroll error.
 */
export function isDiscrepancy(row: VerificationRow): boolean {
  if (row.status === 'OK') return false;
  return !(row.status === 'NOT_CALCULATED' && SYNTHETIC_KEYS.has(row.key));
}

/**
 * Net difference employer − calculated: the net row when both sides have it, else
 * the gross row, else the sum over earnings rows, including lines missing from
 * the payslip (−calculated) and employer-only lines (+employer).
 */
export function computeTotalDifference(rows: VerificationRow[]): number {
  const bothSides = (key: string) =>
    rows.find((r) => r.key === key && r.calculated !== null && r.employer !== null);
  const net = bothSides('net');
  if (net) return net.difference;
  const gross = bothSides('gross');
  if (gross) return gross.difference;
  const earnings = rows.filter(
    (r) =>
      !SYNTHETIC_KEYS.has(r.key) && !isDeductionKey(r.key) && (r.calculated !== null || r.employer !== null),
  );
  return toEur(earnings.reduce<Dec>((acc, r) => acc.plus(r.difference), new D(0)));
}

// ---------------------------------------------------------------------------
// Dispute message
// ---------------------------------------------------------------------------

export type DisputeLocale = 'fi' | 'en';

export const FALLBACK_LABELS: Record<DisputeLocale, Record<string, string>> = {
  fi: {
    base: 'Peruspalkka',
    'bonus.evening': 'Iltalisä',
    'bonus.night': 'Yölisä',
    'bonus.saturday': 'Lauantailisä',
    'bonus.saturdayEveningSundayRate': 'Lauantai-ilta sunnuntaityön korvauksella',
    'bonus.eveningSunday': 'Sunnuntain iltalisä',
    'bonus.nightSunday': 'Sunnuntain yölisä',
    sunday: 'Sunnuntaikorvaus',
    personalBonus: 'Henkilökohtainen lisä',
    responsibilityBonus: 'Vastuulisä',
    unpaidLeave: 'Palkaton poissaolo',
    'overtime.50': 'Ylityö 50 %',
    'overtime.100': 'Ylityö 100 %',
    sick: 'Sairausajan palkka',
    holiday: 'Lomapalkka',
    holidayBonus: 'Lomaraha',
    paidAbsence: 'Palkallinen poissaolo',
    gross: 'Bruttopalkka',
    net: 'Nettopalkka',
    withholding: 'Ennakonpidätys',
    tyel: 'Työeläkemaksu (TyEL)',
    unemployment: 'Työttömyysvakuutusmaksu',
    union: 'Ammattiliiton jäsenmaksu',
  },
  en: {
    base: 'Base pay',
    'bonus.evening': 'Evening bonus',
    'bonus.night': 'Night bonus',
    'bonus.saturday': 'Saturday bonus',
    'bonus.saturdayEveningSundayRate': 'Saturday evening at Sunday rate',
    'bonus.eveningSunday': 'Sunday evening bonus',
    'bonus.nightSunday': 'Sunday night bonus',
    sunday: 'Sunday compensation',
    personalBonus: 'Personal bonus',
    responsibilityBonus: 'Responsibility bonus',
    unpaidLeave: 'Unpaid leave',
    'overtime.50': 'Overtime 50%',
    'overtime.100': 'Overtime 100%',
    sick: 'Sick pay',
    holiday: 'Holiday pay',
    holidayBonus: 'Holiday bonus',
    paidAbsence: 'Paid absence',
    gross: 'Gross pay',
    net: 'Net pay',
    withholding: 'Withholding tax',
    tyel: 'Pension contribution (TyEL)',
    unemployment: 'Unemployment insurance contribution',
    union: 'Union membership fee',
  },
};

/** Format EUR: fi '1 234,56 €', en '€1,234.56'. Negative values get a leading '-'. */
export function formatEur(amount: number, locale: DisputeLocale, signed = false): string {
  const d = dec(amount).toDecimalPlaces(2);
  const negative = d.isNegative() && !d.isZero();
  const [intPart, frac] = d.abs().toFixed(2).split('.');
  const sep = locale === 'fi' ? ' ' : ',';
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  const body = locale === 'fi' ? `${grouped},${frac} €` : `€${grouped}.${frac}`;
  const sign = negative ? '-' : signed && !d.isZero() ? '+' : '';
  return `${sign}${body}`;
}

function formatNumber(n: number, locale: DisputeLocale): string {
  const s = dec(n).toDecimalPlaces(2).toString();
  return locale === 'fi' ? s.replace('.', ',') : s;
}

const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function parseIsoDate(iso: string): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

/** fi: '1.11.–30.11.2026' (or '15.12.2026–14.1.2027'); en: '1 November – 30 November 2026'. */
export function formatPeriod(start: string, end: string, locale: DisputeLocale): string {
  const s = parseIsoDate(start);
  const e = parseIsoDate(end);
  const sameYear = s.y === e.y;
  if (locale === 'fi') {
    const startStr = sameYear ? `${s.d}.${s.m}.` : `${s.d}.${s.m}.${s.y}`;
    return `${startStr}–${e.d}.${e.m}.${e.y}`;
  }
  const startStr = sameYear ? `${s.d} ${EN_MONTHS[s.m - 1]}` : `${s.d} ${EN_MONTHS[s.m - 1]} ${s.y}`;
  return `${startStr} – ${e.d} ${EN_MONTHS[e.m - 1]} ${e.y}`;
}

export interface DisputeMessageInput {
  result: VerificationResult;
  payslip: Payslip;
  locale: DisputeLocale;
  employeeName?: string;
  recipient?: 'payroll' | 'shopSteward';
  /** Labels by row key; take precedence over the built-in fallbacks. */
  labels?: Record<string, string>;
}

function labelFor(row: VerificationRow, input: DisputeMessageInput): string {
  return input.labels?.[row.key] ?? FALLBACK_LABELS[input.locale][row.key] ?? row.label ?? row.key;
}

function quantityNote(row: VerificationRow, payslip: Payslip, locale: DisputeLocale): string {
  const line = payslip.lines.find((l) => l.key === row.key);
  if (!line || line.quantity === undefined || !line.unit || line.unit === 'month') return '';
  const unit = line.unit === 'h' ? 'h' : locale === 'fi' ? 'pv' : 'd';
  return ` (${formatNumber(line.quantity, locale)} ${unit})`;
}

function describeRowFi(row: VerificationRow, label: string, qty: string): string {
  const eur = (n: number, signed = false) => formatEur(n, 'fi', signed);
  switch (row.status) {
    case 'MISSING_ON_PAYSLIP':
      return `- ${label}${qty}: puuttuu palkkalaskelmasta, oma laskelmani ${eur(row.calculated!)}`;
    case 'NOT_CALCULATED':
      return `- ${label}: palkkalaskelmassa ${eur(row.employer!)}, mutta en löytänyt riviä omasta laskelmastani – voisitteko kertoa, mihin se perustuu?`;
    default:
      return `- ${label}${qty}: oma laskelmani ${eur(row.calculated!)}, palkkalaskelmassa ${eur(row.employer!)}, erotus ${eur(row.difference, true)}`;
  }
}

function describeRowEn(row: VerificationRow, label: string, qty: string): string {
  const eur = (n: number, signed = false) => formatEur(n, 'en', signed);
  switch (row.status) {
    case 'MISSING_ON_PAYSLIP':
      return `- ${label}${qty}: missing from the payslip, my calculation ${eur(row.calculated!)}`;
    case 'NOT_CALCULATED':
      return `- ${label}: ${eur(row.employer!)} on the payslip, but I could not find this item in my own calculation – could you explain what it is based on?`;
    default:
      return `- ${label}${qty}: my calculation ${eur(row.calculated!)}, payslip ${eur(row.employer!)}, difference ${eur(row.difference, true)}`;
  }
}

/**
 * Builds a polite, copy-pasteable message to payroll (default) or a shop
 * steward listing every non-OK verification row. When there are no
 * discrepancies, a short "everything matches" note is returned instead (useful
 * as UI copy; callers do not need to special-case it).
 */
export function generateDisputeMessage(input: DisputeMessageInput): string {
  const { result, payslip, locale } = input;
  const recipient = input.recipient ?? 'payroll';
  const period = formatPeriod(payslip.periodStart, payslip.periodEnd, locale);
  const discrepancies = result.rows.filter(isDiscrepancy);
  const total = result.totalDifference;
  const totalAbs = formatEur(Math.abs(total), locale);
  const sign = dec(total);

  if (locale === 'fi') {
    if (discrepancies.length === 0) {
      return `Palkkalaskelma ajalta ${period} vastaa omaa laskelmaani (toleranssi ±${formatEur(result.toleranceEur, 'fi')}). Eroja ei löytynyt.`;
    }
    const lines: string[] = [];
    if (recipient === 'shopSteward') {
      lines.push(
        'Hei,',
        '',
        `pyytäisin apuasi palkkalaskelmani tarkistamisessa. Kävin läpi palkkalaskelmani ajalta ${period} ja vertasin sitä omaan laskelmaani työehtosopimuksen mukaan. Huomasin seuraavat erot:`,
      );
    } else {
      lines.push(
        'Hei,',
        '',
        `kävin läpi palkkalaskelmani ajalta ${period} ja vertasin sitä omaan laskelmaani työehtosopimuksen mukaan. Huomasin seuraavat erot:`,
      );
    }
    lines.push('');
    for (const row of discrepancies) {
      lines.push(describeRowFi(row, labelFor(row, input), quantityNote(row, payslip, 'fi')));
    }
    lines.push('');
    if (sign.lt(0)) {
      lines.push(`Laskelmani mukaan palkkaa näyttäisi puuttuvan yhteensä ${totalAbs}.`);
    } else if (sign.gt(0)) {
      lines.push(`Laskelmani mukaan palkkalaskelman summa on yhteensä ${totalAbs} suurempi kuin oma laskelmani.`);
    }
    lines.push(
      recipient === 'shopSteward'
        ? 'Voisitko auttaa selvittämään asiaa palkanlaskennan kanssa ja tarvittaessa pyytää korjausta?'
        : 'Voisitteko tarkistaa asian ja tarvittaessa korjata erotuksen seuraavaan palkanmaksuun, tai kertoa, mihin laskelma perustuu?',
    );
    lines.push('', 'Kiitos jo etukäteen!', '', 'Ystävällisin terveisin');
    if (input.employeeName) lines.push(input.employeeName);
    return lines.join('\n');
  }

  if (discrepancies.length === 0) {
    return `The payslip for ${period} matches my own calculation (tolerance ±${formatEur(result.toleranceEur, 'en')}). No discrepancies found.`;
  }
  const lines: string[] = [];
  lines.push('Hi,', '');
  lines.push(
    recipient === 'shopSteward'
      ? `I would like to ask for your help with my payslip. I went through my payslip for ${period} and compared it with my own calculation based on the collective agreement. I noticed the following differences:`
      : `I went through my payslip for ${period} and compared it with my own calculation based on the collective agreement. I noticed the following differences:`,
  );
  lines.push('');
  for (const row of discrepancies) {
    lines.push(describeRowEn(row, labelFor(row, input), quantityNote(row, payslip, 'en')));
  }
  lines.push('');
  if (sign.lt(0)) {
    lines.push(`According to my calculation, a total of ${totalAbs} appears to be missing from my pay.`);
  } else if (sign.gt(0)) {
    lines.push(`According to my calculation, the payslip total is ${totalAbs} higher than my own calculation.`);
  }
  lines.push(
    recipient === 'shopSteward'
      ? 'Could you help me clarify this with payroll and request a correction if needed?'
      : 'Could you please check this and, if needed, correct the difference in the next payment, or explain how the amounts were calculated?',
  );
  lines.push('', 'Thank you in advance!', '', 'Best regards');
  if (input.employeeName) lines.push(input.employeeName);
  return lines.join('\n');
}

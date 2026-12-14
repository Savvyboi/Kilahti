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
  CalendarEntry,
  DeductionLine,
  EmployerPayslipLine,
  Payslip,
  PayslipLine,
  TesSchema,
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

export type DisputeLocale = 'fi' | 'en' | 'sv';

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
  sv: {
    base: 'Grundlön',
    'bonus.evening': 'Kvällstillägg',
    'bonus.night': 'Nattillägg',
    'bonus.saturday': 'Lördagstillägg',
    'bonus.saturdayEveningSundayRate': 'Lördagskväll med söndagsersättning',
    'bonus.eveningSunday': 'Söndagens kvällstillägg',
    'bonus.nightSunday': 'Söndagens nattillägg',
    sunday: 'Söndagsersättning',
    personalBonus: 'Personligt tillägg',
    responsibilityBonus: 'Ansvarstillägg',
    unpaidLeave: 'Oavlönad frånvaro',
    'overtime.50': 'Övertid 50 %',
    'overtime.100': 'Övertid 100 %',
    sick: 'Lön för sjukdomstid',
    holiday: 'Semesterlön',
    holidayBonus: 'Semesterpenning',
    paidAbsence: 'Avlönad frånvaro',
    gross: 'Bruttolön',
    net: 'Nettolön',
    withholding: 'Förskottsinnehållning',
    tyel: 'Arbetspensionsavgift (ArPL)',
    unemployment: 'Arbetslöshetsförsäkringspremie',
    union: 'Medlemsavgift till fackförbundet',
  },
};

/** Finnish number and date style: Finnish and Finland-Swedish. */
const nordic = (locale: DisputeLocale) => locale !== 'en';

/** Format EUR: fi/sv '1 234,56 €', en '€1,234.56'. Negative values get a leading '-'. */
export function formatEur(amount: number, locale: DisputeLocale, signed = false): string {
  const d = dec(amount).toDecimalPlaces(2);
  const negative = d.isNegative() && !d.isZero();
  const [intPart, frac] = d.abs().toFixed(2).split('.');
  const sep = nordic(locale) ? ' ' : ',';
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  const body = nordic(locale) ? `${grouped},${frac} €` : `€${grouped}.${frac}`;
  const sign = negative ? '-' : signed && !d.isZero() ? '+' : '';
  return `${sign}${body}`;
}

function formatNumber(n: number, locale: DisputeLocale): string {
  const s = dec(n).toDecimalPlaces(2).toString();
  return nordic(locale) ? s.replace('.', ',') : s;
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
  if (nordic(locale)) {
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
  const unit = line.unit === 'h' ? 'h' : line.unit === 'km' ? 'km' : locale === 'fi' ? 'pv' : locale === 'sv' ? 'dgr' : 'd';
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

function describeRowSv(row: VerificationRow, label: string, qty: string): string {
  const eur = (n: number, signed = false) => formatEur(n, 'sv', signed);
  switch (row.status) {
    case 'MISSING_ON_PAYSLIP':
      return `- ${label}${qty}: saknas på lönespecifikationen, min egen uträkning ${eur(row.calculated!)}`;
    case 'NOT_CALCULATED':
      return `- ${label}: ${eur(row.employer!)} på lönespecifikationen, men jag hittar inte raden i min egen uträkning – kan ni berätta vad den grundar sig på?`;
    default:
      return `- ${label}${qty}: min uträkning ${eur(row.calculated!)}, lönespecifikationen ${eur(row.employer!)}, skillnad ${eur(row.difference, true)}`;
  }
}

function disputeMessageSv(input: DisputeMessageInput, period: string, discrepancies: VerificationRow[], totalAbs: string, sign: Dec): string {
  const recipient = input.recipient ?? 'payroll';
  const lines: string[] = ['Hej,', ''];
  lines.push(
    recipient === 'shopSteward'
      ? `jag skulle behöva din hjälp med min lönespecifikation. Jag har gått igenom lönespecifikationen för ${period} och jämfört den med min egen uträkning enligt kollektivavtalet. Jag hittade följande skillnader:`
      : `jag har gått igenom min lönespecifikation för ${period} och jämfört den med min egen uträkning enligt kollektivavtalet. Jag hittade följande skillnader:`,
    '',
  );
  for (const row of discrepancies) lines.push(describeRowSv(row, labelFor(row, input), quantityNote(row, input.payslip, 'sv')));
  lines.push('');
  if (sign.lt(0)) lines.push(`Enligt min uträkning verkar sammanlagt ${totalAbs} saknas i lönen.`);
  else if (sign.gt(0)) lines.push(`Enligt min uträkning är lönespecifikationens summa sammanlagt ${totalAbs} högre än min egen uträkning.`);
  lines.push(
    recipient === 'shopSteward'
      ? 'Kan du hjälpa mig att reda ut saken med löneräkningen och vid behov begära en rättelse?'
      : 'Kan ni kontrollera saken och vid behov rätta skillnaden i nästa lönebetalning, eller berätta hur beloppen har räknats ut?',
  );
  lines.push('', 'Tack på förhand!', '', 'Med vänliga hälsningar');
  if (input.employeeName) lines.push(input.employeeName);
  return lines.join('\n');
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

  if (locale === 'sv') {
    if (discrepancies.length === 0) {
      return `Lönespecifikationen för ${period} stämmer med min egen uträkning (tolerans ±${formatEur(result.toleranceEur, 'sv')}). Inga skillnader hittades.`;
    }
    return disputeMessageSv(input, period, discrepancies, totalAbs, sign);
  }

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

// ---------------------------------------------------------------------------
// Dispute dossier
// ---------------------------------------------------------------------------

/** One day's own lines (from a per-day calculation) and its entries. */
export interface DossierDay {
  date: string;
  entries: CalendarEntry[];
  lines: PayslipLine[];
}

export interface DossierInput extends DisputeMessageInput {
  tes?: TesSchema;
  /** Payday, YYYY-MM-DD. */
  paymentDate?: string;
  days: DossierDay[];
}

const DOSSIER_TEXT: Record<DisputeLocale, Record<string, string>> = {
  fi: {
    title: 'PALKKALASKELMAN TARKISTUS – SELVITYS',
    period: 'Palkkajakso',
    payday: 'Maksupäivä',
    tes: 'Työehtosopimus',
    valid: 'voimassa',
    rate: 'Palkkaperuste',
    summary: 'Yhteenveto',
    calc: 'oma laskelma',
    employer: 'palkkalaskelma',
    diff: 'erotus',
    total: 'Erotus yhteensä',
    basis: 'Peruste',
    days: 'Päivät',
    noDays: 'Lasketaan viikon tai työaikajakson tunneista, ei yksittäisistä päivistä.',
    missing: 'puuttuu palkkalaskelmasta',
    notCalc: 'ei omassa laskelmassa',
    none: 'Eroja ei löytynyt.',
    sunday: 'sunnuntai- ja pyhätyön korotus {{pct}} % tuntipalkasta',
    overtime: 'ylityö: yli {{daily}} h vuorokaudessa (ensimmäiset {{first}} h +50 %, sitten +100 %) ja yli {{weekly}} h viikossa (+50 %)',
    overtimePeriod: 'jaksotyön ylityö: yli {{threshold}} h jaksossa',
    base: 'peruspalkka {{rate}} €/{{unit}}',
    footer: 'Laskelma on Kilahdella tehty arvio henkilökohtaista tarkistusta varten, eikä se ole oikeudellisesti sitova. Tarkista kohdat työehtosopimuksen tekstistä.',
    weekdays: 'ma,ti,ke,to,pe,la,su',
    holidays: 'myös pyhäpäivinä',
    perHour: '€/h',
    percent: '% tuntipalkasta',
  },
  en: {
    title: 'PAYSLIP CHECK – DOSSIER',
    period: 'Pay period',
    payday: 'Payday',
    tes: 'Collective agreement',
    valid: 'valid',
    rate: 'Pay basis',
    summary: 'Summary',
    calc: 'my calculation',
    employer: 'payslip',
    diff: 'difference',
    total: 'Total difference',
    basis: 'Basis',
    days: 'Days',
    noDays: 'Counted from the hours of the week or work period, not from single days.',
    missing: 'missing from the payslip',
    notCalc: 'not in my calculation',
    none: 'No discrepancies found.',
    sunday: 'Sunday and public holiday increase {{pct}} % of the hourly pay',
    overtime: 'overtime: over {{daily}} h a day (first {{first}} h +50 %, then +100 %) and over {{weekly}} h a week (+50 %)',
    overtimePeriod: 'period-based overtime: over {{threshold}} h in a work period',
    base: 'base pay {{rate}} €/{{unit}}',
    footer: 'This is an estimate made with Kilahti for personal checking and is not legally binding. Check each item against the text of the collective agreement.',
    weekdays: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
    holidays: 'also on public holidays',
    perHour: '€/h',
    percent: '% of hourly pay',
  },
  sv: {
    title: 'GRANSKNING AV LÖNESPECIFIKATION – UTREDNING',
    period: 'Löneperiod',
    payday: 'Betalningsdag',
    tes: 'Kollektivavtal',
    valid: 'i kraft',
    rate: 'Lönegrund',
    summary: 'Sammanfattning',
    calc: 'min uträkning',
    employer: 'lönespecifikationen',
    diff: 'skillnad',
    total: 'Skillnad sammanlagt',
    basis: 'Grund',
    days: 'Dagar',
    noDays: 'Räknas utgående från veckans eller arbetsperiodens timmar, inte enskilda dagar.',
    missing: 'saknas på lönespecifikationen',
    notCalc: 'inte i min uträkning',
    none: 'Inga skillnader hittades.',
    sunday: 'förhöjning för sön- och helgdagsarbete {{pct}} % av timlönen',
    overtime: 'övertid: över {{daily}} h per dygn (de första {{first}} h +50 %, sedan +100 %) och över {{weekly}} h per vecka (+50 %)',
    overtimePeriod: 'övertid i periodarbete: över {{threshold}} h per period',
    base: 'grundlön {{rate}} €/{{unit}}',
    footer: 'Uträkningen är en uppskattning gjord med Kilahti för egen granskning och är inte juridiskt bindande. Kontrollera punkterna mot kollektivavtalets text.',
    weekdays: 'mån,tis,ons,tors,fre,lör,sön',
    holidays: 'även på helgdagar',
    perHour: '€/h',
    percent: '% av timlönen',
  },
};

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? '');
}

function hhmmOf(iso: string): string {
  // Wall-clock time as written in the stored ISO string (Helsinki offset).
  return iso.slice(11, 16);
}

function fmtDay(date: string, locale: DisputeLocale): string {
  const { y, m, d } = parseIsoDate(date);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const wd = DOSSIER_TEXT[locale].weekdays.split(',')[(dow + 6) % 7];
  return nordic(locale) ? `${wd} ${d}.${m}.${y}` : `${wd} ${d} ${EN_MONTHS[m - 1]} ${y}`;
}

/** The TES rule(s) behind a line key, in words; '' when there is no specific rule. */
function ruleBasis(key: string, input: Pick<DossierInput, 'locale' | 'tes' | 'payslip'>): string {
  const L = DOSSIER_TEXT[input.locale];
  const tes = input.tes;
  const n = (v: number) => formatNumber(v, input.locale);
  if (key === 'base') {
    const r = input.payslip.baseRate;
    return fill(L.base, { rate: n(r.effectiveRate), unit: r.unit === 'MONTHLY' ? (input.locale === 'en' ? 'month' : input.locale === 'sv' ? 'mån' : 'kk') : 'h' });
  }
  if (!tes) return '';
  if (key === 'sunday') return fill(L.sunday, { pct: n(tes.sundayMultiplier * 100) });
  if (key.startsWith('overtime.')) {
    const o = tes.overtime;
    return `${fill(L.overtime, { daily: n(o.dailyThresholdHours), first: n(o.dailyFirstTierHours), weekly: n(o.weeklyThresholdHours) })}${
      o.period2wThresholdHours || o.period3wThresholdHours
        ? `; ${fill(L.overtimePeriod, { threshold: [o.period2wThresholdHours, o.period3wThresholdHours].filter(Boolean).map((x) => n(x!)).join(' / ') })}`
        : ''
    }`;
  }
  const rules = tes.bonusRules.filter((r) => r.nameKey === key);
  if (rules.length === 0) return '';
  const wd = L.weekdays.split(',');
  return rules
    .map((r) => {
      const days = [...r.daysOfWeek].sort().map((d) => wd[d - 1]).join(', ');
      const values = [...new Set(Object.values(r.valueByRegion))]
        .map((v) => (r.type === 'FIXED_EUR' ? `${n(v)} ${L.perHour}` : `${n(v * 100)} ${L.percent}`))
        .join(' / ');
      return `${days} ${r.startTime}–${r.endTime}, ${values}${r.appliesOnPublicHoliday ? `, ${L.holidays}` : ''}`;
    })
    .join('; ');
}

/**
 * A structured, printable dossier for a payslip dispute: header (period, TES,
 * pay basis), then for every discrepancy the amounts, the TES rule behind the
 * line and the shifts that earned it (date, time, hours, euros).
 */
export function generateDossier(input: DossierInput): string {
  const { result, payslip, locale, tes } = input;
  const L = DOSSIER_TEXT[locale];
  const eur = (v: number, signed = false) => formatEur(v, locale, signed);
  const out: string[] = [L.title, ''];
  out.push(`${L.period}: ${formatPeriod(payslip.periodStart, payslip.periodEnd, locale)}`);
  if (input.paymentDate) out.push(`${L.payday}: ${fmtDay(input.paymentDate, locale)}`);
  if (tes) out.push(`${L.tes}: ${(locale === 'sv' ? tes.name.sv : undefined) ?? (locale === 'en' ? tes.name.en : tes.name.fi)} (${L.valid} ${formatPeriod(tes.validFrom, tes.validTo, locale)})`);
  out.push(`${L.rate}: ${ruleBasis('base', input)}`);
  if (input.employeeName) out.push(input.employeeName);
  out.push('');

  const discrepancies = result.rows.filter(isDiscrepancy);
  out.push(`${L.summary.toUpperCase()}`);
  if (discrepancies.length === 0) {
    out.push(L.none);
  } else {
    out.push(`${L.total}: ${eur(result.totalDifference, true)}`);
    out.push('');
    discrepancies.forEach((row, i) => {
      const label = labelFor(row, input);
      const amounts =
        row.status === 'MISSING_ON_PAYSLIP'
          ? `${L.calc} ${eur(row.calculated!)}, ${L.missing}`
          : row.status === 'NOT_CALCULATED'
            ? `${L.employer} ${eur(row.employer!)}, ${L.notCalc}`
            : `${L.calc} ${eur(row.calculated!)}, ${L.employer} ${eur(row.employer!)}, ${L.diff} ${eur(row.difference, true)}`;
      out.push(`${i + 1}. ${label}${quantityNote(row, payslip, locale)}: ${amounts}`);
      const basis = ruleBasis(row.key, input);
      if (basis) out.push(`   ${L.basis}: ${basis}`);
      const days = lineDays(row.key, input.days, locale);
      if (days.length > 0) {
        out.push(`   ${L.days}:`);
        for (const d of days) {
          out.push(`   - ${d.label}${d.shifts ? ` ${d.shifts}` : ''}: ${d.quantity ? `${formatNumber(d.quantity, locale)} ${d.unit}, ` : ''}${eur(d.amount)}`);
        }
      } else if (row.key.startsWith('overtime.')) {
        out.push(`   ${L.noDays}`);
      }
      out.push('');
    });
  }
  out.push(L.footer);
  return out.join('\n');
}

export interface LineDay {
  date: string;
  /** Localised weekday and date, e.g. "ma 2.11.2026". */
  label: string;
  /** The day's shifts as "14:00–22:00, …". */
  shifts: string;
  quantity: number;
  unit: string;
  amount: number;
}

/** The days whose own lines include `key`, oldest first. */
function lineDays(key: string, days: DossierDay[], locale: DisputeLocale): LineDay[] {
  return days
    .map((d) => ({ d, lines: d.lines.filter((l) => l.key === key) }))
    .filter((x) => x.lines.length > 0)
    .sort((a, b) => a.d.date.localeCompare(b.d.date))
    .map(({ d, lines }) => ({
      date: d.date,
      label: fmtDay(d.date, locale),
      shifts: d.entries
        .filter((e) => e.type === 'WORK_SHIFT' && e.startIso && e.endIso)
        .map((e) => `${hhmmOf(e.startIso!)}–${hhmmOf(e.endIso!)}`)
        .join(', '),
      quantity: lines.reduce((a, l) => dec(a).plus(l.quantity ?? 0).toNumber(), 0),
      unit: lines[0].unit === 'd' ? (locale === 'fi' ? 'pv' : locale === 'sv' ? 'dgr' : 'd') : (lines[0].unit ?? ''),
      amount: lines.reduce((a, l) => dec(a).plus(l.amount).toNumber(), 0),
    }));
}

export interface LineExplanation {
  /** The TES rule behind the line in words ('' when none). */
  basis: string;
  /** Days that earned the line. */
  days: LineDay[];
  /** The line comes from the week or work period as a whole (overtime), not single days. */
  periodLevel: boolean;
}

/** "Show the math" for one payslip line: its rule and the days behind it. */
export function explainLine(key: string, input: { payslip: Payslip; tes?: TesSchema; locale: DisputeLocale; days: DossierDay[] }): LineExplanation {
  const days = lineDays(key, input.days, input.locale);
  return { basis: ruleBasis(key, input), days, periodLevel: days.length === 0 && key.startsWith('overtime.') };
}

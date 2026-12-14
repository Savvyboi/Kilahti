/**
 * Incomes Register (Tulorekisteri) income types for Kilahti's payslip lines,
 * and a CSV payroll summary for transcribing into Palkka.fi or for a
 * bookkeeper. PURE TypeScript.
 *
 * Codes from vero.fi "Palkkojen tulolajit: 200-sarja" and "Tulolajien
 * erityistilanteet" (checked 2026-12-14):
 * 201 Aikapalkka, 206 Iltatyökorvaus, 211 Lauantaityökorvaus, 213 Lomaraha,
 * 221 Sunnuntaityökorvaus, 232 Viikkolepokorvaus, 234 Vuosilomakorvaus,
 * 235 Ylityökorvaus, 236 Yötyökorvaus, 216 Muu maksettu lisä,
 * 238 Muu säännöllinen lisä. Holiday pay and sick pay have no type of their
 * own: they are reported as Aikapalkka (201) with the absence reason.
 * Tax-free allowances are 300-series codes and benefits 200-series too, but
 * they are left out here and listed as "not mapped".
 */
import { dec, toEur } from './money';
import type { Payslip, PayslipLine } from './types';

export interface IncomeType {
  code: string;
  nameFi: string;
}

export const INCOME_TYPES: Record<string, IncomeType> = {
  '201': { code: '201', nameFi: 'Aikapalkka' },
  '206': { code: '206', nameFi: 'Iltatyökorvaus' },
  '211': { code: '211', nameFi: 'Lauantaityökorvaus' },
  '213': { code: '213', nameFi: 'Lomaraha' },
  '216': { code: '216', nameFi: 'Muu maksettu lisä' },
  '221': { code: '221', nameFi: 'Sunnuntaityökorvaus' },
  '232': { code: '232', nameFi: 'Viikkolepokorvaus' },
  '234': { code: '234', nameFi: 'Vuosilomakorvaus' },
  '235': { code: '235', nameFi: 'Ylityökorvaus' },
  '236': { code: '236', nameFi: 'Yötyökorvaus' },
  '238': { code: '238', nameFi: 'Muu säännöllinen lisä' },
};

/** The income type of a payslip line, or null when it is not reported as wages here. */
export function incomeTypeFor(line: Pick<PayslipLine, 'key' | 'category'>): IncomeType | null {
  const k = line.key;
  if (k === 'weeklyRest' || k.startsWith('weeklyRest')) return INCOME_TYPES['232'];
  if (k === 'lomakorvaus') return INCOME_TYPES['234'];
  switch (line.category) {
    case 'BASE':
    case 'SICK':
    case 'HOLIDAY':
    case 'PAID_ABSENCE':
      return INCOME_TYPES['201'];
    case 'HOLIDAY_BONUS':
      return INCOME_TYPES['213'];
    case 'OVERTIME':
      return INCOME_TYPES['235'];
    case 'SUNDAY':
      return INCOME_TYPES['221'];
    case 'PERSONAL':
      return INCOME_TYPES['238'];
    case 'BONUS': {
      const name = k.replace(/^bonus\./, '');
      if (name.startsWith('evening')) return INCOME_TYPES['206'];
      if (name.startsWith('night')) return INCOME_TYPES['236'];
      if (name.startsWith('saturday')) return INCOME_TYPES['211'];
      if (name.startsWith('sunday')) return INCOME_TYPES['221'];
      return INCOME_TYPES['216'];
    }
    default:
      return null;
  }
}

export interface IncomeTypeRow {
  code: string;
  nameFi: string;
  amount: number;
  /** Payslip line keys summed into this row. */
  keys: string[];
}

/** Payslip lines summed by income type, by code; unmapped lines are returned apart. */
export function summarizeByIncomeType(payslip: Pick<Payslip, 'lines'>): { rows: IncomeTypeRow[]; unmapped: PayslipLine[] } {
  const by = new Map<string, { type: IncomeType; amount: ReturnType<typeof dec>; keys: string[] }>();
  const unmapped: PayslipLine[] = [];
  for (const l of payslip.lines) {
    const type = incomeTypeFor(l);
    if (!type) {
      unmapped.push(l);
      continue;
    }
    const cur = by.get(type.code) ?? { type, amount: dec(0), keys: [] };
    cur.amount = cur.amount.plus(l.amount);
    if (!cur.keys.includes(l.key)) cur.keys.push(l.key);
    by.set(type.code, cur);
  }
  const rows = [...by.values()]
    .map((v) => ({ code: v.type.code, nameFi: v.type.nameFi, amount: toEur(v.amount), keys: v.keys }))
    .sort((a, b) => a.code.localeCompare(b.code));
  return { rows, unmapped };
}

/** One employee's row group in the payroll summary. */
export interface PayrollSummaryEmployee {
  name: string;
  periodStart: string;
  periodEnd: string;
  paymentDate: string;
  payslip: Pick<Payslip, 'lines'>;
}

const csvCell = (v: string | number) => {
  const s = typeof v === 'number' ? v.toFixed(2) : v;
  // Neutralise spreadsheet formulas and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v !== 'number' ? `'${s}` : s;
  return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * CSV (semicolon-separated, as Finnish Excel expects) with one row per
 * employee and income type: name, period, payday, code, income type, amount.
 * Amounts use a dot decimal so they parse anywhere.
 */
export function payrollSummaryCsv(employees: PayrollSummaryEmployee[]): string {
  const out = ['Työntekijä;Jakso alkaa;Jakso päättyy;Maksupäivä;Tulolaji;Selite;Summa €'];
  for (const e of employees) {
    for (const r of summarizeByIncomeType(e.payslip).rows) {
      out.push([e.name, e.periodStart, e.periodEnd, e.paymentDate, r.code, r.nameFi, r.amount].map(csvCell).join(';'));
    }
  }
  return `${out.join('\r\n')}\r\n`;
}

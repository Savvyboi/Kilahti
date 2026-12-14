/**
 * Dispute dossier and the Swedish dispute message (roadmap 2.6).
 */
import { describe, expect, it } from 'vitest';
import { generateDisputeMessage, generateDossier, verifyPayslip } from '../../engine/verification';
import type { CalendarEntry, EmployerPayslipLine, Payslip, TesSchema } from '../../engine/types';

const payslip: Payslip = {
  periodStart: '2026-11-01',
  periodEnd: '2026-11-30',
  baseRate: { unit: 'HOURLY', tesMinimum: 13, effectiveRate: 13, hourlyRate: 13, source: 'TES' },
  lines: [
    { key: 'base', labelKey: 'payslip.base', category: 'BASE', quantity: 16, unit: 'h', rate: 13, amount: 208 },
    { key: 'bonus.evening', labelKey: 'bonus.evening', category: 'BONUS', quantity: 8, unit: 'h', rate: 4.5, amount: 36 },
    { key: 'overtime.50', labelKey: 'payslip.overtime.50', category: 'OVERTIME', quantity: 2, unit: 'h', rate: 19.5, amount: 39 },
  ],
  grossPay: 283,
  deductions: [],
  totalDeductions: 0,
  netPay: 283,
  workedMinutes: 960,
  warnings: [],
};

const tes: TesSchema = {
  id: 't',
  name: { fi: 'Testi-TES', en: 'Test agreement', sv: 'Testavtal' },
  union: 'X',
  validFrom: '2026-01-01',
  validTo: '2027-12-31',
  standardWeeklyHours: 40,
  monthlyToHourlyDivisor: 160,
  sundayMultiplier: 1,
  regions: ['PKS'],
  vaativuustasot: [],
  bonusRules: [
    { id: 'e', nameKey: 'bonus.evening', type: 'FIXED_EUR', daysOfWeek: [1, 2, 3, 4, 5], startTime: '18:00', endTime: '24:00', valueByRegion: { PKS: 4.5 }, appliesOnPublicHoliday: false },
  ],
  overtime: { dailyThresholdHours: 8, dailyFirstTierHours: 2, dailyFirstTierMultiplier: 0.5, dailySecondTierMultiplier: 1, weeklyThresholdHours: 40, weeklyMultiplier: 0.5 },
} as TesSchema;

const entry = (date: string, from: string, to: string): CalendarEntry => ({
  id: date,
  date,
  type: 'WORK_SHIFT',
  startIso: `${date}T${from}:00+02:00`,
  endIso: `${date}T${to}:00+02:00`,
});

const days = [
  {
    date: '2026-11-03',
    entries: [entry('2026-11-03', '14:00', '22:00')],
    lines: [
      { key: 'base', labelKey: 'payslip.base', category: 'BASE' as const, quantity: 8, unit: 'h' as const, rate: 13, amount: 104 },
      { key: 'bonus.evening', labelKey: 'bonus.evening', category: 'BONUS' as const, quantity: 4, unit: 'h' as const, rate: 4.5, amount: 18 },
    ],
  },
  {
    date: '2026-11-02',
    entries: [entry('2026-11-02', '14:00', '22:00')],
    lines: [
      { key: 'base', labelKey: 'payslip.base', category: 'BASE' as const, quantity: 8, unit: 'h' as const, rate: 13, amount: 104 },
      { key: 'bonus.evening', labelKey: 'bonus.evening', category: 'BONUS' as const, quantity: 4, unit: 'h' as const, rate: 4.5, amount: 18 },
    ],
  },
];

const employer: EmployerPayslipLine[] = [
  { key: 'base', amount: 208 },
  { key: 'bonus.evening', amount: 18 },
];
const result = verifyPayslip(payslip, employer);

describe('generateDossier', () => {
  it('itemises each difference with its rule and the shifts behind it (fi)', () => {
    const text = generateDossier({ result, payslip, locale: 'fi', tes, days, paymentDate: '2026-12-15' });
    const lines = text.split('\n');
    expect(lines[0]).toBe('PALKKALASKELMAN TARKISTUS – SELVITYS');
    expect(text).toContain('Palkkajakso: 1.11.–30.11.2026');
    expect(text).toContain('Maksupäivä: ti 15.12.2026');
    expect(text).toContain('Työehtosopimus: Testi-TES (voimassa 1.1.2026–31.12.2027)');
    expect(text).toContain('Palkkaperuste: peruspalkka 13 €/h');
    expect(text).toContain('Erotus yhteensä: -57,00 €');
    expect(text).toContain('1. Iltalisä (8 h): oma laskelma 36,00 €, palkkalaskelma 18,00 €, erotus -18,00 €');
    expect(text).toContain('   Peruste: ma, ti, ke, to, pe 18:00–24:00, 4,5 €/h');
    // Days are sorted by date, whatever order they came in.
    expect(text).toContain('   - ma 2.11.2026 14:00–22:00: 4 h, 18,00 €\n   - ti 3.11.2026 14:00–22:00: 4 h, 18,00 €');
    expect(text).toContain('2. Ylityö 50 % (2 h): oma laskelma 39,00 €, puuttuu palkkalaskelmasta');
    expect(text).toContain('yli 8 h vuorokaudessa (ensimmäiset 2 h +50 %, sitten +100 %) ja yli 40 h viikossa (+50 %)');
    expect(text).toContain('Lasketaan viikon tai työaikajakson tunneista');
    // Matching rows (base) are left out.
    expect(text).not.toContain('Peruspalkka (16 h)');
    expect(lines[lines.length - 1]).toMatch(/^Laskelma on Kilahdella tehty arvio/);
  });

  it('English and Swedish', () => {
    const en = generateDossier({ result, payslip, locale: 'en', tes, days });
    expect(en).toContain('Pay period: 1 November – 30 November 2026');
    expect(en).not.toContain('Payday');
    expect(en).toContain('Collective agreement: Test agreement (valid 1 January 2026 – 31 December 2027)');
    expect(en).toContain('Total difference: -€57.00');
    expect(en).toContain('   - Mon 2 November 2026 14:00–22:00: 4 h, €18.00');

    const sv = generateDossier({ result, payslip, locale: 'sv', tes, days, paymentDate: '2026-12-15' });
    expect(sv.split('\n')[0]).toBe('GRANSKNING AV LÖNESPECIFIKATION – UTREDNING');
    expect(sv).toContain('Betalningsdag: tis 15.12.2026');
    expect(sv).toContain('Kollektivavtal: Testavtal (i kraft 1.1.2026–31.12.2027)');
    expect(sv).toContain('1. Kvällstillägg (8 h): min uträkning 36,00 €, lönespecifikationen 18,00 €, skillnad -18,00 €');
    expect(sv).toContain('   Grund: mån, tis, ons, tors, fre 18:00–24:00, 4,5 €/h');
    expect(sv).toContain('2. Övertid 50 % (2 h): min uträkning 39,00 €, saknas på lönespecifikationen');
  });

  it('says so when nothing differs, and works without a TES', () => {
    const ok = verifyPayslip(payslip, [...employer.filter((l) => l.key !== 'bonus.evening'), { key: 'bonus.evening', amount: 36 }, { key: 'overtime.50', amount: 39 }]);
    const text = generateDossier({ result: ok, payslip, locale: 'fi', days });
    expect(text).toContain('Eroja ei löytynyt.');
    expect(text).not.toContain('Työehtosopimus:');
    expect(text).toContain('Palkkaperuste: peruspalkka 13 €/h');
  });

  it('describes percentage bonuses and Sunday pay from the TES', () => {
    const pctTes = {
      ...tes,
      sundayMultiplier: 1,
      bonusRules: [{ ...tes.bonusRules[0], type: 'PERCENTAGE', valueByRegion: { PKS: 0.25 }, appliesOnPublicHoliday: true }],
    } as TesSchema;
    const p2: Payslip = { ...payslip, lines: [...payslip.lines, { key: 'sunday', labelKey: 'payslip.sunday', category: 'SUNDAY', quantity: 8, unit: 'h', rate: 13, amount: 104 }] };
    const r2 = verifyPayslip(p2, employer);
    const text = generateDossier({ result: r2, payslip: p2, locale: 'en', tes: pctTes, days });
    expect(text).toContain('Basis: Mon, Tue, Wed, Thu, Fri 18:00–24:00, 25 % of hourly pay, also on public holidays');
    expect(text).toContain('Basis: Sunday and public holiday increase 100 % of the hourly pay');
  });
});

describe('Swedish dispute message', () => {
  it('lists the differences in Swedish with Nordic number style', () => {
    const msg = generateDisputeMessage({ result, payslip, locale: 'sv', employeeName: 'Anna' });
    expect(msg.startsWith('Hej,\n\njag har gått igenom min lönespecifikation för 1.11.–30.11.2026')).toBe(true);
    expect(msg).toContain('- Kvällstillägg (8 h): min uträkning 36,00 €, lönespecifikationen 18,00 €, skillnad -18,00 €');
    expect(msg).toContain('- Övertid 50 % (2 h): saknas på lönespecifikationen, min egen uträkning 39,00 €');
    expect(msg).toContain('sammanlagt 57,00 € saknas i lönen');
    expect(msg.endsWith('Med vänliga hälsningar\nAnna')).toBe(true);
  });

  it('shop steward variant', () => {
    const msg = generateDisputeMessage({ result, payslip, locale: 'sv', recipient: 'shopSteward' });
    expect(msg).not.toContain('Kan ni kontrollera');
  });
});

# Kilahti

Privacy-first salary calculator and payslip verifier for shift workers in Finland.
Pick your collective agreement (TES), log shifts and absences, and compare the
expected pay with your employer's payslip line by line. All data stays in your browser.

> Calculations are estimates for personal verification only and are not legally
> binding payroll advice.

## Status

The calculation engine and the Paneeli UI are in place: a month calendar with weekly
totals on the left and a data panel (Päivä / Jakso / Tarkistus) on the right, stacking
on phones. The design reference lives in `docs/design/`.

## Development

```bash
npm install
npm test          # Vitest
npm run coverage  # Vitest with coverage thresholds on src/engine
npm run typecheck
npm run dev
```

## Layout

| Path | What it is |
|---|---|
| `src/engine/` | Pure TypeScript calculation engine (no React) |
| `src/engine/calculator.ts` | `calculatePayslip`: entries + profile + TES → payslip |
| `src/engine/holidays.ts` | Finnish public holidays and eves for any year |
| `src/engine/shiftSplitter.ts` | Splits shifts at local midnight (DST-aware) and allocates bonus windows |
| `src/engine/overtime.ts` | Daily / weekly and jaksotyö (2 or 3 week) overtime |
| `src/engine/payTableResolver.ts` | Resolves the base rate from TES, pay group, experience and region |
| `src/engine/deductions.ts` | Tax card withholding, TyEL, unemployment insurance, union fee |
| `src/engine/verification.ts` | Payslip comparison and FI/EN dispute message |
| `src/engine/tes/` | Zod schema, registry and TES JSON files |
| `src/engine/taxRates/` | Yearly statutory rates |
| `src/db/` | Dexie (IndexedDB) storage and JSON backup/restore |
| `src/store/` | Zustand UI state |
| `src/ui/` | Paneeli UI: `model/` (live data + engine wiring), `lib/` (dates, periods, formatting), `components/` |
| `src/i18n/` | Finnish and English translations |

Money math uses `decimal.js`; amounts are rounded to cents at line level.

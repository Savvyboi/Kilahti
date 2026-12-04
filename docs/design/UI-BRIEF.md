# Paneeli UI – implementation brief

The user chose **Sketch 2 · Paneeli**. Reference markup (Design Component format, not React):
- `docs/design/paneeli-desktop.dc.html` (desktop, 1440 wide)
- `docs/design/paneeli-phone.dc.html` (phone, 390 wide)

Read the reference for structure, classes, copy and interactions. Port it to React + TypeScript.
`{{t.x}}` holes map to strings in the design's `var T = { fi: {...}, en: {...} }` near the bottom of the file:
reuse that wording. The mock numbers (13,45 €/h, the EMP object, etc.) are fake: always use real engine data.

## Ground rules
- React 19, TypeScript strict, no new dependencies. Use `className` with the classes already in
  `src/ui/theme.css` (ported verbatim from the design). New rules go in a CSS file next to your
  component (e.g. `src/ui/components/Calendar.css`, imported from the component). Phone overrides:
  `@media (max-width: 720px)` in your own CSS file, following the phone reference.
- Accessibility as in the design: real `<button>`, `<label>`, `aria-pressed`, `role="tab"`, 44px targets,
  `aria-label` on icon buttons, focus-visible outlines (already in theme.css).
- i18n: all copy via `useTranslation()`. Your strings go ONLY in your own pair of files
  `src/i18n/ui/<area>.fi.json` + `src/i18n/ui/<area>.en.json` (same keys in both, same `{{vars}}`),
  read as `t('ui.<area>.<key>')`. Existing shared keys in `src/i18n/fi.json`/`en.json` (e.g.
  `payslip.*`, `deduction.*`, `bonus.*`, `entryType.*`, `holiday.*`, `warning.*`, `profile.*`, `common.*`)
  may be read but DO NOT edit those two files.
- Data: `usePaneeli()` from `src/ui/model/PaneeliContext.tsx` (profile, tes, period, weeks, weekTotals,
  days, result.payslip / verification / flaggedDates / flaggedKeys, templates, payPeriodRecord, periodConfig).
  Writes: `src/ui/model/actions.ts` (saveDay, updateProfile, saveEmployerLines, setPayPeriodConfig).
  UI state: `useAppStore` (selectedMonth, selectedDate, setSelectedDate, goToPreviousMonth/NextMonth,
  panelTab/setPanelTab, isProfileSheetOpen/openProfileSheet/closeProfileSheet, locale/setLocale).
- Formatting: `src/ui/lib/format.ts` (fmtMoney, fmtHours, fmtRange, fmtRangeShort, parseDecimal, ...);
  dates: `src/ui/lib/time.ts`; holidays: `getFinnishPublicHolidays(year)` in `src/engine/holidays.ts`
  (names via `t('holiday.<key>')` – check the object shape there).
- Do not edit files owned by another agent (list below). If you need something in a shared file
  (`PaneeliContext.tsx`, `actions.ts`, `compute.ts`, `format.ts`, `time.ts`, `theme.css`, `App.tsx`,
  the store), make the smallest additive change (new export), never change existing signatures.
- Do not commit or push. Do not run `npm install`.
- Check your work: `npx tsc -b` and `npx oxlint src` must be clean for your files, and `npx vitest run`
  must stay green. Pure helpers you add (not components) should get tests under `src/tests/ui/`.

## Ownership
- **Shell + calendar agent**: `Header.tsx`, `Footer.tsx`, `Legend.tsx`, `Calendar.tsx` (+ any helper
  components/CSS prefixed `Calendar*`/`Header*`), i18n area `shell` and `calendar`.
- **Panel agent**: `DataPanel.tsx`, `DayTab.tsx`, `PeriodTab.tsx`, `CheckTab.tsx`, `DayTimeline.tsx`
  (+ `Panel*` helpers/CSS), i18n area `panel`.
- **Profile agent**: `ProfileStrip.tsx`, `ProfileSheet.tsx` (+ `Profile*` helpers/CSS), i18n area `profile`.
- **Lead** (not you): `App.tsx`, `layout.css`, model/, lib/.

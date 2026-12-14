# TES coverage (batch 1)

Batch 1 adds 11 agreements on top of the 5 Tier 1 files (16 total). Per-sector notes with unverified figures are in `transport.md`, `health.md`, `industry.md` and `services.md`. `finlex-list.md` holds the partial Finlex list (only 7 verified entries; the rest is unverified).

Held back: `kemian-perusteollisuus-tes-2025` (unit of the table assumed, generally-binding status unconfirmed). It is described in `industry.md` but has no JSON file.

All figures came from text reads of union/Finlex pages and PDFs and need a human spot-check against the official PDF before release. Placeholders and guesses are called out in each file's `sourceNote`.

## Batch 2

Adds 17 agreements (34 TES files in total): logistics (2), health and care (5), process industry (5), services (5). Notes per file are in `b2-*.md`. `kemian-perusteollisuus-tes-2025` is now included, with units derived from the monthly/hourly ratio (divisor about 162, not stated in the TES).
`finlex-list.md` is the full list of 212 Finlex decisions; about 180 agreements are still without data, many of them not shift-relevant (education, white-collar, arts, forestry).

## Batch 3

Adds the agreements earlier batches skipped, using secondary sources where needed (marked "secondary" or "computed" in each `sourceNote`). Notes per file: `b3-*.md`. Items still without data are listed there with the reason.

## Batch 4: public sector and Posti

Adds KVTES (`kvtes-2026`) and the Posti agreement (`viestinvalitys-logistiikka-tes-2026`), and replaces the outdated SOTE-sopimus figures with the level pay (tasopalkka) tables of 1.10.2026. Notes are in `b4-public-posti.md`. The old SOTE file is kept as an engine test fixture in `src/tests/fixtures/sote-legacy.json`, because the calculator tests are computed by hand from its figures.

## Batch 5: Ammattiliitto Pro

Adds 32 agreements negotiated by Ammattiliitto Pro (89 TES files in total): 13 industry white-collar agreements, 11 service and finance agreements and 8 company agreements. Notes, duplicates and the agreements left out are in `b5-pro.md`.

## Schema additions (roadmap phase 1)

Optional fields a TES file can now use. None of the bundled files set them yet: each needs a check against the TES text before it is turned on.

- `bonusRules[].includeInOvertimeBase` (default false): the bonus is part of the hourly pay the overtime premium (korotusosa) is computed on. The engine adds the bonus's average per worked hour in the pay period to the premium base. Sunday pay never enters it.
- `overtime.periodPlannedAbsenceHoursPerWeekday` (default `standardWeeklyHours / 5`): hours a planned absence takes off a jakso's overtime threshold per absent weekday (keskeytynyt jakso). Unplanned absences take off the hours rostered for that day.
- `payTables[]`: other pay tables of the same TES with `validFrom` / `validTo`, e.g. the table before or after a pay rise. Each slice lists vaativuustasot by the same ids as the main table; shifts are priced with the table in force on their date, and a pay period that straddles a change is split.

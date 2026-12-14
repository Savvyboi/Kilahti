# Data sources and ingestion plan

Status as of 2026-12-03. This is the summary for the calculation engine and TES JSON authors. The full research, with a source URL for every claim and VERIFIED / UNVERIFIED markers, is in [`docs/research/`](research/):

- [`research-tes-sources.md`](research/research-tes-sources.md): where TES texts and pay tables are published, Finlex open data API, robots.txt, copyright.
- [`research-tier1-tes.md`](research/research-tier1-tes.md): the five Tier 1 agreements, periods, increases, pay tables, supplements, divisors.
- [`research-statutory.md`](research/research-statutory.md): withholding tax, TyEL, unemployment and sickness insurance, public holidays, Working Hours Act.

Every number below must be checked against the cited PDF before it goes into a TES JSON file. Some PDFs were read through a text converter that truncated long documents.

## 1. Recommendation in short

1. **Hand-curate the TES JSON files; do not build a fully automatic pay-table scraper.** Pay tables are PDFs whose layout differs per union and per year. There is no open dataset or HTML table to scrape. A person reading the PDF and writing JSON, with a source URL and page number per value, is cheaper and safer than PDF table extraction for a few dozen agreements.
2. **Automate change detection instead.** A small scheduled job (e.g. GitHub Action, weekly) that lists Finlex records and watches known union pay-table URLs, and opens an issue when something new appears or a file hash changes. A human then updates the JSON.
3. **Store facts, not texts.** Keep euro amounts, percentages, time windows and dates with citations. Link to the official PDFs; do not rehost them or copy long passages (see section 4).
4. **Compute holidays locally** and keep yearly statutory rates in `src/engine/taxRates/<year>.ts`, updated once a year from Vero's decision (published around 20 November).

## 2. Where TES data lives

| Source | What | Format | Notes |
|---|---|---|---|
| **Finlex open data API** `https://opendata.finlex.fi/finlex/avoindata/v1` (doc type `collective-agreement-general-applicability-decision`) | All ~160 generally binding TES (yleissitovat) | Akoma Ntoso XML metadata (parties, dates, validity), agreement itself as a text-based PDF that includes pay tables | No auth, needs a `User-Agent`, may return 429. No licence stated. Lags months behind signing (example: signed 27.2.2026, on Finlex 17.8.2026). Finlex web pages are JS-rendered; use the API. |
| **Union sites** (PAM, AKT, SuPer, JHL, Teollisuusliitto, Rakennusliitto) | TES PDFs, and for PAM/AKT/SuPer separate pay-table PDFs per effective date | PDF (AKT also HTML text) | Earliest source for new rounds. No reuse terms stated. pam.fi robots.txt allows everything. |
| **KT (kt.fi)** | Public sector: SOTE-sopimus, HYVTES, KVTES | PDF | Not on Finlex as yleissitova. Needs its own adapter. |
| **Employer federations** (Kaupan liitto, MaRa, Palta, HALI, Kiinteistötyönantajat) | Guidance, some tables | PDF / HTML | Kaupan liitto confirms the 160 divisor. Teknologiateollisuus and RT keep texts in members-only areas: do not crawl those. |
| tespalkka.fi, WageIndicator | Third-party aggregators | HTML | Useful for cross-checking only. No licence. |

No open, machine-readable dataset of Finnish TES pay tables was found.

## 3. Tier 1 agreements (what the engine needs to know)

| TES | Period | Next increase | Divisor | Pay structure | Supplements |
|---|---|---|---|---|---|
| Kaupan alan TES | 1.2.2025–31.1.2028 | 1.5.2027 +2.4 % | 160 | PKS / muu Suomi; groups A–D (new classification from 1.10.2026); experience steps | Fixed €/h, sales staff: ilta 4.18/4.00, yö 6.28/6.01, la 5.46/5.27; Sunday +100 %. Unchanged since 1.5.2022. Logistics staff have different rates. |
| MaRa TES | 1.4.2025–31.3.2028 | 1.7.2027 +2.4 % | 159 (127 / 149 for night and three-shift work) | No regions; groups 1–5; experience steps | Ilta 1.40, yö 2.37 €/h (1.43 / 2.43 from 1.7.2027); no Saturday supplement; Sunday +100 %. Jaksotyö 112.5 h / 3 weeks. |
| Kiinteistöpalvelualan TES | 1.4.2025–31.3.2028 | 1.7.2027 (~+2.4 %) | 161 | 10 point-based groups, no regions or experience steps | Ilta 0.73, yö 1.36 €/h; Saturday only on special Saturdays; Sunday +100 % |
| Vartiointialan TES | 1.4.2025–31.3.2028 | 1.7.2027 +2.4 % | 162 | PKS / muu Suomi; levels I–V incl. IIIA, IVA; perus / 2 v / 7 v | Ilta 1.14, yö 2.51, la 2.23 €/h from 1.9.2026; Sunday +100 %. Jaksotyö 120 h / 3 weeks. |
| Sote (see below) | | | | | Percentage-based supplements |

**"SOTE / HYVTES" is four agreements, not one:**

- Yksityisen sosiaalipalvelualan TES (HALI; 1.1.2026–30.4.2028): ilta 15 % (18–21), yö 30 % (40 % jaksotyö), la 25 %, Sunday +100 %; divisor 163/160/153; has a regional cost class.
- Terveyspalvelualan TES (HALI with Tehy, SuPer; 1.5.2026–30.4.2028): ilta 15 %, yö 35 % (45 % jaksotyö), la 20 %, Sunday +100 % (from the 2024–26 text, to re-check).
- SOTE-sopimus (public, wellbeing services counties; 1.5.2025–29.2.2028): ilta 15 % (18–22), yö 30 % (22–07; 40 % jaksotyö), la 20 % (06–18), Sunday +100 %; divisor 163 or 152.
- HYVTES (public, non-sote staff): same period as SOTE-sopimus; not researched in detail.

**Schema implications for the engine thread:**

- `BonusRule` needs both `FIXED_EUR` and `PERCENTAGE` (already in spec), and supplements can differ by **staff group within one TES** (Kauppa sales vs logistics), not only by region.
- Supplement values and pay tables change on **different dates**, so the JSON needs effective-dated values (e.g. `validFrom` per table / per rule), not one `validFrom` per file.
- Night supplement can differ for jaksotyö vs normal work (sote).
- Divisor can depend on weekly hours (sote, MaRa).
- Each value should carry `source: { url, page }`.

## 4. Licensing and copyright

- Copyright Act (404/1961) 9 § exempts laws and authority decisions. A TES is a private agreement, so its text is probably protected; the general-applicability decision itself probably is not. No authoritative statement was found (our analysis, not legal advice).
- Act 949/2011 obliges free publication of generally binding TES; that is an access right, not a reuse licence.
- Individual pay amounts are facts. A complete systematic copy of tables could attract database protection (Copyright Act 49 §).
- Finlex open data states no licence.

**Approach:** encode values with citations, link to originals, don't redistribute PDFs, and get a short legal opinion (or ask PAM/Finlex) before public launch.

## 5. Statutory data (non-TES)

| Item | 2026 | 2027 | Ages | Source |
|---|---|---|---|---|
| TyEL employee | 7.30 % | 7.30 % | from month after 17 to 68/69/70 by birth year | Vero decision, TELA |
| Unemployment insurance (employee) | 0.89 % | 0.74 % (osaomistaja 0.35 %) | from the month after the 18th birthday to the month of the 65th | HE 187/2026, Vero, Työllisyysrahasto |
| TyEL lower limit | 71.72 €/month | 74.27 €/month | | Varma, Ilmarinen (checked 2026-12-14) |
| Päivärahamaksu | 0.88 % (0 under €17,255/yr) | 0.82 % (0 under €17,870/yr) | 16–67 | **Already inside the tax card %**; do not deduct separately |
| Sairaanhoitomaksu | 1.10 % | 1.11 % | all | Inside the tax card % |

Contributions and the tax year follow the payday (maksupäivä), not the work date.

Yearly source: Vero's decision on withholding percentage calculation ("ennakonpidätysprosenttien laskentaperusteista palkkatuloa varten"), published around 20 November (2027: VH/4933/00.01.00/2026). Older payslips (2025 and earlier) need the 53–62 TyEL rate of 8.65 %.

**Withholding tax:** tax card = base %, additional %, and one **annual** income limit tracked cumulatively per employer; only income above the limit goes at the additional %. No tax card: 60 %. The Vero API is for payers only (certificate + key); users enter their tax card by hand. The spec's `periodIncomeLimit` should be renamed to an annual limit plus "income so far this year".

**Public holidays:** compute locally (Easter algorithm). Legal basis Vuosilomalaki 162/2005 4 §. Add Pentecost (always Sunday) to the spec list, and flag Midsummer Eve, Christmas Eve and Easter Saturday as non-weekdays that are not church holidays (TES-specific treatment).

**Working Hours Act 872/2019:** daily overtime still exists (16 §: over 8 h/day, first 2 h +50 %, then +100 %). Weekly overtime +50 %. Jaksotyö: overtime +50 % for the first 12 h (2 weeks) / 18 h (3 weeks), then +100 %; max 80 h / 2 weeks, 120 h / 3 weeks. TES rules often differ and override.

Finland has no statutory minimum wage. Lomaraha comes only from TES or the employment contract.

## 6. Corrections to the spec

1. Kaupan TES example supplements are correct, but apply to sales staff only and have been fixed since 2022. Divisor is 160.
2. "SOTE-sopimus / HYVTES" is four separate agreements; pick which one Tier 1 means (suggest SOTE-sopimus for public nurses and Yksityisen sosiaalipalvelualan TES for private care).
3. `taxCard.periodIncomeLimit` should be an annual limit with cumulative tracking.
4. Päivärahamaksu and sairaanhoitomaksu are inside the tax %, so do not add them as deductions.
5. Unemployment insurance falls to 0.74 % in 2027; `taxRates/2027.ts` is needed.
6. Add helluntai to holidays.

## 7. Ingestion workflow

```
watcher (weekly CI job)
  ├─ Finlex API: list collective-agreement-general-applicability-decision, diff against known IDs/dates
  ├─ Union pay-table pages (PAM, AKT, SuPer, JHL, KT): fetch, hash PDFs, diff
  └─ on change → open GitHub issue "TES update: <name> <date>" with links
human curator
  ├─ reads PDF, updates src/engine/tes/data/<tes>.json with effective-dated values + source url/page
  └─ PR → Zod validation + golden tests (known payslip examples)
```

Crawler rules: descriptive User-Agent, respect robots.txt, rate-limit (≤1 req/s, back off on 429), never enter members-only areas, cache by hash. Mark union-only data as "provisional" until the agreement appears in Finlex.

Optional later: a PDF table extraction helper (pdfplumber) to draft JSON for the curator to review.

## 8. Open items

- Whether Kaupan TES was ended early at 31.1.2027 (notice deadline is around now).
- Kaupan PKS group A 6th-year figure (2550 vs 2250; likely 2250).
- Euro tables and cost-class rules for yksityinen sosiaalipalveluala; TPTES 2026 PDF URL and divisor.
- Employer-side URLs for MaRa, Kiinteistötyönantajat, PALTA.
- Finlex open data licence; Vero rounding rule for withholding.

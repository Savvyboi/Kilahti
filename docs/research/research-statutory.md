# Kilahti: research on statutory (non-TES) payroll data, 2026 and 2027

Research date: 2026-12-03. Each claim carries a source URL and a status:
- **[V] verified**: read on the cited page during this research. Official sources (vero.fi, Finlex, valtioneuvosto, Työllisyysrahasto) are preferred. Where only a secondary source could be fetched, this is said.
- **[U] unverified**: from search-result titles, secondary sources only, or background knowledge. Re-check before relying on it.

Note: the session's web-fetch budget ran out near the end (100 fetches/hour). That affected items 5 (Nager.Date, python-holidays) and parts of 6, which are marked [U].

---

## 1. Summary table of values

| Item | 2026 | 2027 | Age range / conditions | Status | Primary source |
|---|---|---|---|---|---|
| TyEL employee contribution (työntekijän työeläkemaksu) | **7.30% for all ages** | **7.30% for all ages** | From the start of the month after turning 17. Ends at 68 (born ≤1957), 69 (born 1958–1961) or 70 (born ≥1962) | [V] | Vero decision on withholding bases, 2026 and 2027 (links below); Varma 21.11.2025; TELA release 6.10.2026 |
| TyEL employer average (excl. employee share) | ~17.35% (total 24.85% basic incl. employee share, per Elo) | 17.10% average; total 24.4% | – | [V] | Elo PDF 2026; TELA/STT 6.10.2026 |
| TyEL insurance threshold | €71.72/month (2026) | not found | – | [V] 2026 | Elo PDF 2026 |
| Employee unemployment insurance (palkansaajan työttömyysvakuutusmaksu) | **0.89%** | **0.74%** (HE 187/2026, passed 10.11.2026) | **18–64**: from the month after turning 18 to the end of the month of turning 65 | [V] | Vero 2026/2027 decisions; Työllisyysrahasto 27.8.2026; istuntosali HE 187/2026; Tulorekisteri guidance |
| Employer unemployment insurance | 0.31% up to €2,509,500 payroll; 1.23% above | 0.26% up to €2,568,000; 1.04% above | – | [V] | Elo 2026; istuntosali HE 187/2026 |
| Health insurance daily allowance contribution (päivärahamaksu) | **0.88%** | **0.82%** | Ages 16–67 (from the month after turning 16 until the end of the month of turning 68). **Zero if annual wage + entrepreneur income is below €17,255 (2026) / €17,870 (2027).** Above the threshold it applies to all income, including the part under the threshold | [V] | Vero guide "Vakuutetun sairausvakuutusmaksu" (18.12.2025); Vero 2026/2027 withholding-basis decisions; Talousmedia 21.11.2026 |
| Medical care contribution (sairaanhoitomaksu), earned income | 1.10% | 1.11% | Tax-card based, all ages | [V] | Vero 2026/2027 decisions |
| Medical care contribution, pension/benefit income | 1.49% | 1.50% | – | [V] (2027 secondary) | Veronmaksajat; Talousmedia |
| Employer health insurance contribution | 1.91% | 1.87% | Ages 16–67 | [V] | Elo 2026; Talousmedia 2027 |
| Yle tax | 2.5% of income above €15,150, max €160 | same | Age 18+ | [V] | Vero 2026/2027 decisions |
| Withholding when there is no tax card | 60% | 60% | – | [V] | Vero guide "Ennakonpidätyksen toimittaminen", sec. 4.5 / 6.1.1 |

### Sources for the table
- Vero, decision on withholding calculation bases for 2026 (VH/5046/00.01.00/2025, 20.11.2025): https://vero.fi/syventavat-vero-ohjeet/paatokset/47363/verohallinnon-paatos-ennakonpidatysprosenttien-laskentaperusteista-palkkatuloa-varten-ja-ennakonkannossa-maarattavan-ennakkoveron-laskentaperusteista-vuodelle-2026/ [V]
- Vero, the same decision for 2027 (VH/4933/00.01.00/2026, 19.11.2026): https://www.vero.fi/syventavat-vero-ohjeet/paatokset/47363/verohallinnon-paatos-ennakonpidatysprosenttien-laskentaperusteista-palkkatuloa-varten-ja-ennakonkannossa-maarattavan-ennakkoveron-laskentaperusteista-vuodelle-2027/ [V]. This one document gives the 2027 values for TyEL (7.30%, age limits by birth year), unemployment insurance (0.74%, 18–64), päivärahamaksu (0.82%, €17,870), sairaanhoitomaksu (1.11%) and Yle tax. **It is the best single annual source for the app.**
- Varma, "The Ministry of Social Affairs and Health has confirmed the earnings-related pension contributions for 2026" (21.11.2025): https://www.varma.fi/en/this-is-varma/current-issues/news-and-articles/news/2025-q4/the-ministry-of-social-affairs-and-health-has-confirmed-the-earnings-related-pension-contributions-for-2026/ [V]
- TELA / STT, "Työeläkemaksut vuonna 2027" (6.10.2026; 7.30% for all age groups; a proposal that STM confirms by decree in November): https://www.sttinfo.fi/tiedote/72387781/tyoelakemaksut-vuonna-2027?lang=fi [V]. I could not fetch the STM confirmation itself. The Vero 2027 decision of 19.11.2026 already uses 7.30%.
- Veronmaksajat, history of TyEL employee rates 2014–2026: https://www.veronmaksajat.fi/neuvot/henkiloverotus/tyo-elake-ja-etuudet/ansiotulojen-verot-ja-maksut/elakevakuutusmaksut-2026---2014/ [V]
- Elo, Sosiaalivakuutusmaksut 2026 (PDF): https://www.elo.fi/-/media/files/vakuuttaminen-esitteet/sosiaalivakuutusmaksut_2026.pdf [V]. The PDF table layout was garbled in extraction, but its values match the other sources.
- Työllisyysrahasto release, 27.8.2026: https://www.tyollisyysrahasto.fi/porssitiedotteet/2026.08.27-tyollisyysrahaston-hallintoneuvosto-esittaa-tyottomyysvakuutusmaksujen-alentamista [V]
- HE 187/2026 vp (2027 unemployment insurance contributions, 2nd reading 10.11.2026): https://istuntosali.fi/en/laki/he-187-2026 [V, secondary aggregator]; https://www.edilex.fi/he/20260187 [U, not fetched]
- Tulorekisteri guidance on unemployment insurance ages: https://vero.fi/tulorekisteri/yritykset-ja-organisaatiot/suorituksen-maksajat/palkkatiedot/vakuuttamisen-tiedot/ty%C3%B6tt%C3%B6myysvakuuttaminen/ [V]
- Vero guide "Vakuutetun sairausvakuutusmaksu" (VH/7273/00.01.00/2025, 18.12.2025): https://www.vero.fi/syventavat-vero-ohjeet/ohje-hakusivu/338472/vakuutetun-sairausvakuutusmaksu2/ [V]
- Veronmaksajat, sickness insurance contributions 2014–2026: https://www.veronmaksajat.fi/neuvot/henkiloverotus/tyo-elake-ja-etuudet/ansiotulojen-verot-ja-maksut/sairausvakuutusmaksut/ [V]
- Talousmedia on the 2027 sickness insurance contributions (based on the STM bulletin of 19.11.2026): https://talousmedia.fi/valtioneuvosto-vahvisti-vuoden-2027-sairausvakuutusmaksut-palkansaajan-paivaraha/ [V, secondary]. The official valtioneuvosto page https://valtioneuvosto.fi/-/1271139/vuoden-2027-sairausvakuutusmaksut-on-asetettu exists but returned an error [U].
- Palkanlaskijan opas, "Palkkahallinnon tärkeät luvut 2027" (secondary summary, matches the above): https://palkanlaskijanopas.fi/taulukot/palkkahallinnon-tarkeat-luvut/palkkahallinnon-tarkeat-luvut-2027/ [V, secondary]

---

## 2. Details by topic

### 2.1 TyEL employee contribution
- **2026: a flat 7.30% for all age groups. The spec is correct.** [V] The higher rate for ages 53–62 (+1.5 percentage points, 8.65% in 2025) ended at the close of 2025, when the transition period of the 2017 pension reform finished. Accrual is now 1.5% for everyone. Sources: Varma 21.11.2025 (link above); Veronmaksajat table (2025: 7.15 / 8.65 / 7.15).
- **2027: 7.30% for all ages.** [V] Sources: TELA/STT 6.10.2026; Vero 2027 decision, 19.11.2026.
- **Age limits** [V]: from the start of the month after the employee turns 17, until the end of the month of turning 68 (born ≤1957), 69 (born 1958–1961) or 70 (born ≥1962). Sources: Vero 2026/2027 decisions; Veronmaksajat; Palkanlaskijan opas.
- App implication: keep the rate in a per-year table with an optional age-band structure, even though 2026–2027 is flat. Older payslips (2025 and earlier) need the 53–62 band (8.65%).
- **Spec note:** the "63–67/68" upper band no longer matters for rates. What remains is the birth-year-dependent end of the insurance obligation (68/69/70).

### 2.2 Employee unemployment insurance contribution
- 2026: **0.89%** [V]. 2027: **0.74%** [V]. HE 187/2026 was passed on 10.11.2026 and enters into force on 1.1.2027.
- **Ages: 18–64** [V]. The contribution starts in the month after turning 18 and ends after the month of turning 65 (Tulorekisteri: "Vakuuttamisvelvollisuus päättyy, kun työntekijä täyttää 65 vuotta"). The lower limit was 17 until 31.7.2022 and has been 18 since 1.8.2022.
- **Correction to the brief's hint:** the upper limit of the unemployment insurance contribution has **not** moved with the pension age. It is still fixed at 65 [V, per the Tulorekisteri page and both Vero decisions, which say "18–64-vuotiaille"]. Only the TyEL upper limit is birth-year dependent.
- Changes yearly. Työllisyysrahasto proposes the rates in August, the government bill follows in September, Parliament passes it in November or December, and it takes effect on 1 January.

### 2.3 Sickness insurance contributions
- **Päivärahamaksu**: 0.88% (2026), 0.82% (2027). Annual threshold €17,255 (2026), €17,870 (2027). [V]
  - Below the threshold the contribution is 0%. Once the threshold is reached, "päivärahamaksu peritään myös tulorajan alittavasta tulonosasta", i.e. it applies to the whole income. [V] (Vero guide sec. 3.2.2)
  - Ages: from the month after turning 16, until the end of the month of turning 68. [V]
- **Sairaanhoitomaksu**: 1.10% (2026), 1.11% (2027) on earned income. [V]
- **How it is collected:** the payer withholds the insured person's sickness insurance contribution *as part of the tax withholding* (vero.fi guide sec. 5.2: "Suorituksen maksaja pidättää tulosta vakuutetun sairausvakuutusmaksun osana ennakonpidätystä"). The tax card guide says "**Ennakonpidätysprosentti sisältää vakuutetun sairausvakuutusmaksun**" [V] (https://www.vero.fi/syventavat-vero-ohjeet/ohje-hakusivu/338196/verokortti-ja-ennakkovero/). Both päivärahamaksu and sairaanhoitomaksu are added into the card's base and additional percentages (Vero 2026/2027 decisions, lisäprosentti rule) [V].
  - However, "Työnantajan on palkkaa maksaessaan ilmoitettava ennakonpidätyksenä perimänsä päivärahamaksun määrä palkansaajalle" [V]. **Payslips therefore usually show a päivärahamaksu line, but it is part of the total withheld tax, not an extra deduction.**
  - **App implication:** do NOT subtract päivärahamaksu separately from net pay, or it will be double-counted. Withholding = card % × gross taxable pay, and the päivärahamaksu line is an informational breakdown (≈ rate × pay). [V for the rule; the exact payslip presentation varies by payroll software [U].]
- Changes yearly. STM/Kela proposals come in autumn and the Government decree is issued around mid-to-late November (2027: STM bulletin 19.11.2026).

### 2.4 Withholding tax (ennakonpidätys)
Authoritative sources:
- Vero guide "Ennakonpidätyksen toimittaminen" (current: VH/7526/00.01.00/2025, 19.12.2025, valid from 1.1.2026): https://vero.fi/syventavat-vero-ohjeet/ohje-hakusivu/48735/ and https://www.vero.fi/syventavat-vero-ohjeet/ohje-hakusivu/48735/ennakonpidatyksen-toimittaminen11/ [V]
- Vero guide "Verokortti ja ennakkovero" (12.12.2024): https://www.vero.fi/syventavat-vero-ohjeet/ohje-hakusivu/338196/verokortti-ja-ennakkovero/ [V]
- Verohallinnon päätös ennakonpidätyksen toimittamistavoista ja määrästä (VH/6384/00.01.00/2025, 17.12.2025, valid from 1.1.2026; legal basis EPL 6 §): https://vero.fi/syventavat-vero-ohjeet/paatokset/47346/ [V]. It covers special cases (pensions, benefits at a minimum of 25%, joint payments at 50%, and so on). Ordinary salary is handled through ennakkoperintäasetus 1124/1996, §§ 3, 4, 7–10 and 12–15.
- Verohallinnon päätös ennakonpidätysprosenttien laskentaperusteista palkkatuloa varten (annual, published around 20 November): 2026 and 2027 links above [V]
- Vero consumer page: https://vero.fi/henkiloasiakkaat/verokortti-ja-veroilmoitus/verokortti/veroprosentti-ja-tuloraja/ [V]

How a salary tax card works [V unless marked]:
1. **Three values**: the withholding percentage (veroprosentti or "perusprosentti" in common usage), the **additional percentage (lisäprosentti)**, and **one annual income limit (vuosituloraja)**. "Palkan verokortissa on yksi vuosituloraja."
2. **Validity**: the basic card is valid **1.1.–31.12. since 2025**. Before that it ran from February to January, and the 2024 guide still says 1.2.–31.12. A change card (muutosverokortti) replaces the earlier card for the same income and is valid until 31.12. The card that applies is the one valid on the **payment date**.
3. **Income limit is cumulative per payer**: "Maksajan on otettava tulorajassa huomioon maksettavan tulon lisäksi kaikki verokortin voimassaoloaikana [maksetut tulot]". The base percentage applies until cumulative pay under the card reaches the limit. The part above the limit is withheld at the lisäprosentti "loppuvuoden ajan" (for the rest of the year). With several employers, each applies the limit to its own payments.
4. **No per-pay-period split of the limit** in the current system [V that the card has a single annual limit and that the guide contains no period table]. The old cards had period income limits for 1 day, 7 days, 14 days and a month. [U] My understanding is that these were dropped when cumulative annual limits were introduced around 2017–2018; I could not find the exact source of that change. **Spec correction:** do not split the limit by pay-period length. Track year-to-date gross pay against the annual limit, and split a payment that crosses the limit into a base-% part and a lisä-% part.
5. **Percentage rules**: the base percentage is rounded **up** to the nearest 0.5 percentage point, with a maximum of 60.0. The lisäprosentti is the state marginal rate for the income bracket plus municipal tax, church tax (members only), sairaanhoitomaksu and päivärahamaksu (where they apply), in 0.5-point steps. It is at least 2 points above the base percentage, with a maximum of 60.0.
6. **What the percentage includes**: state income tax, municipal tax, church tax, the insured person's sickness insurance contributions (sairaanhoitomaksu and päivärahamaksu) and Yle tax are all built into the card percentage. **The app does not need church tax or municipal rates**; the user enters the card values. [V]
7. **Employee TyEL and unemployment contributions are NOT in the percentage** ("työntekijän eläke- ja työttömyysvakuutusmaksut eivät sisälly palkan ennakonpidätysprosenttiin"). They are deducted separately by the employer. They are treated as deductions when Vero *computes* the card percentage (Vero 2027 decision sec. 4.3). [V]
8. **Withholding base**: withholding is computed on the withholdable pay (ennakonpidätyksen alainen palkka), i.e. gross taxable pay including taxable fringe benefits. It is **not** reduced by the employee TyEL or unemployment contributions, because those are already accounted for in the card percentage. [U, partly: the guide says withholding is computed on "ennakonpidätyksen alainen tulo" at the card %, and the duunitori.fi example says "bruttopalkasta". I did not find an explicit sentence stating that the employee contributions are not deducted first. Standard Finnish payroll practice agrees.]
9. **No tax card / no withholding information**: 60%. [V]
10. **Rounding of the withheld amount** (whole cents vs euros): not verified [U]. Check ennakkoperintäasetus 1124/1996 on Finlex.

Machine-readable data and APIs:
- **Vero API** (https://vero.fi/tietoa-verohallinnosta/kehittaja/vero-api/) [V]. It requires a user-specific certificate **and** a software-specific API key and is aimed at software vendors. The withholding interfaces ("Ennakonpidätystiedot maksajille kysely", operation postGetWithholdingPercentage, plus the notification service) are **for payers** (employers and payroll offices) querying their employees' cards ([V] https://vero.fi/tietoa-verohallinnosta/kehittaja/vero-api/rajapintojen-kayttotapauksia/verokorttien-kysely-notifikaatiopalvelulla/). **Not usable by a consumer app for an individual's own card.**
- There is a file-transfer procedure for payers ("Palkan ennakonpidätystietojen suorasiirtomenettely", record format VKESSPAE): https://vero.fi/contentassets/4be5ede7345a4b32a394d7a230ae807c/verohallinto_palkan-ennakonpidatystietojen-suorasiirtomenettely-2025.pdf [U, title only]. Also payer-only.
- **Vero's tax percentage calculator (veroprosenttilaskuri)**: an online tool only. No public API was found [U].
- **Incomes Register (Tulorekisteri)**: interfaces are for reporting payers and for data users with statutory rights. Individuals can view their own data in OmaVero / Tulorekisteri e-services but get no open API [U; not fetched].
- **Recommendation**: the user enters the base %, lisä %, annual income limit and YTD income from their tax card or payslip. Keep the yearly statutory contribution rates (above) in a versioned JSON in the repo, refreshed each December from the Vero withholding-basis decision.

### 2.5 Finnish public holidays
Legal basis [V]:
- **Vuosilomalaki 162/2005, 4 § 3 mom.**: a weekday (arkipäivä) is "a day other than Sundays, church festivals, Independence Day, Christmas Eve, Midsummer Eve, Easter Saturday and the First of May". These days are therefore not counted as holiday days. Source (English translation, amendments up to 346/2019): https://data.finlex.fi/api/media/statute-foreign-language-translation/184199/mainPdf/main.pdf [V]
- **Church festivals (kirkolliset juhlapäivät)**: Christmas Day, St Stephen's Day (2nd Christmas Day), New Year's Day, Epiphany, Good Friday, Easter Sunday, Easter Monday, Ascension Day, Pentecost (helluntai), Midsummer Day and All Saints' Day. Source: Suomen Yrittäjät, quoting the working-hours context: https://www.yrittajat.fi/tyonantajalle/tyosuhde/vapaat-ja-poissaolot [V, secondary]. The underlying law is the church legislation (kirkkolaki/kirkkojärjestys) [U].
- **Työaikalaki 872/2019, 17 § and 20 §**: Sunday work ("sunnuntaityö") needs consent or a contract term and is paid at **+100%** ("Sunnuntaityöstä on maksettava 100 prosentilla korotettu palkka"). Secondary sources describe Sunday work as work done "sunnuntaina tai muuna kirkollisena juhlapäivänä". The fetched statute text gave the wording as "Sunnuntaina tai kansallisena juhlapäivänä" in 17 §. [V for the +100% rate; the exact wording of the 17 § day list is U because the fetch tool may have misquoted it.] Many collective agreements extend Sunday pay to Independence Day and May Day, and add rules for the eves. These are TES matters.

Check of the spec's list:

| Day | Rule | 2026 | 2027 | In spec | Status |
|---|---|---|---|---|---|
| Uudenvuodenpäivä | 1 Jan | Thu 1.1. | Fri 1.1. | yes | [V] church festival |
| Loppiainen | 6 Jan | Tue 6.1. | Wed 6.1. | yes | [V] |
| Pitkäperjantai | Easter −2 | 3.4. | 26.3. | yes | [V] (dates computed locally) |
| Pääsiäispäivä | Easter Sunday | 5.4. | 28.3. | yes | [V] |
| 2. pääsiäispäivä | Easter +1 | 6.4. | 29.3. | yes | [V] |
| Vapunpäivä | 1 May | Fri 1.5. | Sat 1.5. | yes | [V] (Vuosilomalaki 4 §) |
| Helatorstai | Easter +39 | 14.5. | 6.5. | yes | [V] |
| **Helluntaipäivä** | Easter +49 (always Sunday) | 24.5. | 16.5. | **missing** | [V] church festival. Add it as a holiday flag. It is a Sunday anyway, so it rarely changes pay, but some TES treat it as a "pyhä". |
| Juhannuspäivä | Sat 20–26 Jun | 20.6. | 26.6. | yes | rule [U, background knowledge]; listed as a church festival [V] |
| Pyhäinpäivä | Sat 31 Oct–6 Nov | 31.10. | 6.11. | yes | rule [U]; listed [V] |
| Itsenäisyyspäivä | 6 Dec | Sun 6.12. | Mon 6.12. | yes | [V] |
| Joulupäivä | 25 Dec | yes | yes | yes | [V] |
| Tapaninpäivä | 26 Dec | yes | yes | yes | [V] |
| **Juhannusaatto** | Fri 19–25 Jun | 19.6. | 25.6. | flag | [V] *not* a church festival, but excluded from holiday days by VLL 4 §. Usually a de facto day off; pay effect is TES-specific |
| **Jouluaatto** | 24 Dec | Thu | Fri | flag | [V] same as above |
| **Pääsiäislauantai** | Easter −1 | 4.4. | 27.3. | flag | [V] same as above (VLL 4 §) |

Recommendation: **compute holidays locally**. Easter comes from the Gregorian computus, and the other days are fixed or derived from Easter and the "Saturday in a date window" rule. This is under about 30 lines of code, has no network dependency, and was checked here for 2026 and 2027. Model each day with flags: `churchFestival`, `vllNonWeekday` (VLL 4 §, which adds the eves and Easter Saturday), `nationalHoliday` (6.12, 1.5). TES-specific rules ("arkipyhä", eves, Sunday-pay scope) belong in the TES config.

External machine-readable sources (for cross-checking in tests only):
- Nager.Date: https://date.nager.at/API (endpoint pattern `/api/v3/PublicHolidays/{year}/FI`) and https://github.com/nager/Nager.Date [U, not fetched; the budget ran out].
- Python `holidays` library: has a Finland calendar [U, not fetched].
- University of Helsinki Almanac Office (the official compiler of the Finnish almanac) offers a name-day/calendar interface: https://almanakka.helsinki.fi/en/name-days/name-day-interface [U; terms and pricing not fetched].

### 2.6 Työaikalaki 872/2019 (in force 1.1.2020)
Sources: English translation (amendments up to 1405/2019) https://finlex.fi/api/media/statute-foreign-language-translation/40781/mainPdf/main.pdf [V]; Finnish original https://www.finlex.fi/api/media/statute/695592/mainPdf/main.pdf [V]; EK application guide https://ek.fi/wp-content/uploads/Uusi-tyoaikalaki-soveltamisohje.pdf [V].

- **Correction to the spec:** the 2019 Act **did NOT abolish daily overtime.** 16 §: "Yleistyöaikaa noudatettaessa vuorokautista ylityötä on työ, joka ylittää kahdeksan tuntia vuorokaudessa". Weekly overtime is work over 40 hours a week that is not daily overtime. Confirmed by the Finnish text, the English translation and the EK guide. [V]
- **Overtime pay, 20 §** [V]:
  - Daily overtime: +50% for the first 2 hours, then +100%.
  - Weekly overtime: +50%.
  - Jaksotyö (period-based work): +50% for the first 12 overtime hours in a 2-week period (18 hours in a 3-week period), then +100%.
  - Lisätyö (additional work that is not overtime): regular pay ("vähintään palkka").
  - Sunday work: +100%.
- **Jaksotyö, 7 §** [V]: only in the listed sectors (security, transport, health care, media and others). Regular time is at most **120 h per 3 weeks** or **80 h per 2 weeks**. It can be averaged as 240 h over two consecutive 3-week periods, with at most 128 h in either one (or 88 h in a 2-week period).
- **Maximum working time, 18 §** [V]: on average at most 48 h a week over 4 months, including overtime. This replaced the old Act's overtime caps.
- **Rest periods** [V]: daily rest of 11 h (25 §); weekly rest of 35 h, with at least 24 h consecutive (27 §).
- **Time off in lieu, 21 §** [V]: overtime and Sunday pay can be converted to time off, to be given within 6 months.
- Collective agreements (TES) commonly override these rules under 34 §. The app should treat the statutory rules as the fallback and the TES rules as primary.

**Vuosilomalaki and lomaraha** [V]: the Annual Holidays Act (162/2005) contains holiday pay (lomapalkka, §§ 9–15) and holiday compensation (lomakorvaus, §§ 16–19) but **no holiday bonus**. "Lomaraha, toisin kuin vuosilomakorvaus, ei ole lakiin perustuva oikeus työntekijälle" (https://www.minilex.fi/a/lomaltapaluuraha-ja-lomaraha). Lomaraha comes from the TES, the employment contract or established workplace practice. The spec's TES-based treatment is correct. Holiday-pay calculation methods (for example the percentage rule of 9 % / 11.5 % for hourly workers under VLL 12 §) are statutory fallbacks [U, not fetched in this session].

**Finlex open data API** [V] (https://www.finlex.fi/en/open-data/integration-quick-guide):
- Base URL `https://opendata.finlex.fi/finlex/avoindata/v1`. REST, returns Akoma Ntoso XML (some endpoints JSON). No authentication. TLS 1.2+.
- A `User-Agent` header is **required**. Rate limiting returns HTTP 429.
- Endpoints include `/akn/fi/act/statute/{year}/{number}/fin@`, `/akn/fi/act/statute/list` and `/akn/fi/act/statute-consolidated/{year}/{number}/fin@/main.akn` (zip via `Accept: application/zip`).
- Licence not stated on the page [U].
- Collective agreement endpoints are not documented on the quick-guide page. Generally binding TES documents exist on data.finlex.fi, e.g. `https://data.finlex.fi/api/media/collective-agreement-general-applicability-decision/...` [V, URL pattern seen in search results].
- Useful for linking statute text in the app, not for rates. Rates are not in Finlex in machine-readable form.

### 2.7 Minimum wage
- **Finland has no statutory minimum wage.** [V] (Eurofound, https://www.eurofound.europa.eu/en/countries/finland/minimum-wage: Finland "does not have statutory minimum wages"). Minimum pay comes from collective agreements, many of which are **generally binding** (yleissitova). Where there is no TES and no agreed pay, the Employment Contracts Act chapter 2 § 10 requires "customary and reasonable" pay.
- The Finnish Government has concluded that implementing the EU minimum wage directive needs no law changes: https://valtioneuvosto.fi/-/1410877/vahimmaispalkkadirektiivin-taytantoonpano-ei-edellyta-lakimuutoksia-suomessa [U, title only].
- Generally binding agreements are confirmed by the yleissitovuuden vahvistamislautakunta and published on Finlex (data.finlex.fi collective-agreement documents) [U for the publishing mechanism].

---

## 3. Where each value is published and when it changes

| Value | Authoritative publisher | Publication rhythm |
|---|---|---|
| TyEL employee and employer rates | TELA proposal (early October); STM decree confirms (November); insurers (Elo, Ilmarinen, Varma) publish tables | Yearly. Proposal around Oct 6, confirmation around Nov 20, in force 1 Jan |
| Unemployment insurance rates | Työllisyysrahasto proposal (August); government bill (September); Parliament (November/December) | Yearly, set by law each year |
| Päivärahamaksu, sairaanhoitomaksu, päivärahamaksu income threshold, employer health insurance contribution | STM/Valtioneuvosto decree (around mid-November); Kela; Vero | Yearly |
| **All of the above in one document, as used for withholding** | **Verohallinnon päätös ennakonpidätysprosenttien laskentaperusteista palkkatuloa varten [year]** (vero.fi/syventavat-vero-ohjeet/paatokset/47363/) | Yearly, around 20 November. **Recommended single source for the app's yearly update** |
| Withholding procedure rules | Vero guide "Ennakonpidätyksen toimittaminen" (ohje 48735); VHp on withholding methods (paatokset/47346); ennakkoperintäasetus 1124/1996 | Updated mid-December, valid from 1 Jan, often largely unchanged |
| Individual tax card values | OmaVero / the employee's tax card | Per person; base card each January, change card any time |
| Public holidays | Law (VLL 4 §, church law); compute locally | Static rules |
| Working-time rules | Työaikalaki 872/2019 (Finlex) | Rarely changes |
| Minimum wage | None statutory; TES only | – |

---

## 4. Corrections and additions to the spec

1. **TyEL 7.30% flat in 2026: correct** [V]. It is also 7.30% in 2027 [V]. Add the birth-year-dependent end of the obligation (68/69/70) and the start at the month after turning 17. For back-validating 2025 and earlier payslips, add the 53–62 band (8.65%).
2. **Unemployment insurance 0.89%, ages 18–64: correct for 2026** [V]. **2027 = 0.74%** [V]. The upper limit is still a fixed 65; it did *not* follow the pension age. The contribution starts in the month after turning 18 and ends after the month of turning 65.
3. **Päivärahamaksu**: 2026 0.88% (threshold €17,255); 2027 0.82% (threshold €17,870); ages 16–67. **It is included in the tax-card withholding percentage.** The payslip shows it only as information. Do not deduct it a second time.
4. **Withholding**: the tax card has **one annual income limit**, tracked cumulatively per payer from 1.1. (the card is valid 1.1.–31.12. since 2025). **No per-pay-period split of the limit.** A payment that crosses the limit is split between the base and lisä rates. Without a tax card the rate is 60%. Church, municipal and Yle tax and sickness insurance contributions are all inside the card %. Employee TyEL and unemployment contributions are outside the card % and are deducted separately.
5. **No consumer API exists for tax cards** (the Vero API is for payers, with a certificate and API key). Use manual entry.
6. **Holidays**: the spec list is correct, but **add Pentecost (helluntai, a church festival, always a Sunday)** and add **flags** for Juhannusaatto, Jouluaatto and Pääsiäislauantai. These three are not church festivals, but VLL 4 § excludes them from weekdays. Compute locally; use Nager.Date or python-holidays only as test cross-checks.
7. **Overtime**: **correction: daily overtime still exists in Työaikalaki 872/2019** (16 §; +50% for 2 hours, then +100%). The spec claim that it was abolished in the 2020 law is **wrong**. Weekly overtime is +50%. Jaksotyö overtime is +50% for the first 12 h (2-week period) or 18 h (3-week period), then +100%. Sunday work is +100%.
8. **Lomaraha**: not statutory; based on the TES or the employment contract [V]. The spec is correct.
9. **Minimum wage**: none statutory [V]. Use the minimum tables of the applicable TES.

## 5. Open items / not verified
- The official STM decree text for 2027 TyEL rates and the official valtioneuvosto page for 2027 sickness insurance contributions (both fetches failed). The values are corroborated by the Vero 2027 decision [V].
- The exact Finnish wording of Työaikalaki 17 § on which days count as Sunday work: the statute fetch returned "kansallisena juhlapäivänä", while secondary sources say "kirkollisena juhlapäivänä". Check on Finlex.
- The rounding rules for the withheld amount, and an explicit Vero statement that employee contributions do not reduce the withholding base.
- Nager.Date and python-holidays details; the Juhannus and Pyhäinpäivä date-window rules (from background knowledge; computed dates are consistent with the calendar).
- The Finlex open-data licence.

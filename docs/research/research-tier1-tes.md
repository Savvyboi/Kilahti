# Tier 1 TES research for Kilahti (status as of 2026-12-03)

Legend: **[VERIFIED]** = read directly from a primary source (union/employer/Finlex PDF or page) via fetch.
**[DERIVED]** = computed by me from verified figures. **[UNVERIFIED]** = not confirmed from a primary source, or the source was only partly readable.

Method note: all PDFs were read through a web-fetch tool that converts PDFs to text and sometimes truncates long documents (the full Kaupan TES PDF only came through up to roughly page 38). Direct `curl` downloads of pam.fi were blocked by the sandbox proxy, so no PDF was parsed locally. Every table figure below should be re-checked against the PDF before it goes into JSON.

---

## 0. Spec check: Kaupan alan TES 2026 example figures

| Spec figure | Value in spec | Real value | Status |
|---|---|---|---|
| Iltalisä (myyjät) PKS / muu Suomi | 4.18 / 4.00 €/h | 4,18 / 4,00 €/h | **Correct** [VERIFIED] |
| Yölisä (myyjät) PKS / muu Suomi | 6.28 / 6.01 €/h | 6,28 / 6,01 €/h | **Correct** [VERIFIED] |
| Lauantailisä (myyjät) PKS / muu Suomi | 5.46 / 5.27 €/h | 5,46 / 5,27 €/h | **Correct** [VERIFIED] |
| Sunnuntai | +100 % | Double pay ("kaksinkertainen palkka") on Sundays, church holidays, Independence Day and May Day | **Correct** [VERIFIED] |

Sources:
- PAM palkankorotusohje 2025–2028: https://pam.fi/wp-content/uploads/2025/03/Kaupan-palkankorotusohje-vuosille-2025-2028.pdf
- PAM Taskutes Kauppa (08/2025): https://www.pam.fi/wp-content/uploads/2025/08/Taskutes_Kauppa_suomi.pdf

Caveats to put in the spec:
1. These are the **1.5.2022 levels**, frozen for the whole 2025–2028 period. The 1.8.2026 and 1.5.2027 rounds include "no increase to work-time supplements" (PAM ohje; Kaupan liitto: https://kauppa.fi/en/uutishuone/2025/03/13/detailed-content-of-the-settlement-for-the-collective-agreement-for-the-commercial-sector/).
2. The figures apply to **myyjät** (sales staff) only. Logistics and office staff have different supplements (see §1).
3. Time windows for myyjät: ilta Mon–Fri and Sun 18–24; yö Mon–Sat 00–06; lauantai Sat 13–24. Sunday evening in Nov–Dec is 8,36 / 8,00 €/h (PAM ohje). [VERIFIED]
4. A third-party blog (expert-zoom.com) gives different time windows (ilta "noin 18–21", yö 23–06) and a 163 divisor. Both are **wrong** for Kaupan TES and should not be used as a source.

---

## 1. Kaupan alan TES (PAM / Kaupan liitto)

### Period [VERIFIED]
- **validFrom 2025-02-01, validTo 2028-01-31.** Either party may terminate the final year, effective 2027-01-31 (Kaupan liitto summary above; PAM ohje).
- Status on 2026-12-03: I found no source saying the agreement was terminated. Termination for 31.1.2027 would have to be announced around now, so check this. [UNVERIFIED]

### Pay increases [VERIFIED] (PAM ohje + Kaupan liitto)
| Date | Increase |
|---|---|
| 2025-05-01 | +2,9 % (general and table); provision sellers' fixed component +66 € (0,41 €/h) |
| 2026-08-01 | +2,5 % (general and table); provision fixed component +58 € (0,36 €/h); supplements not increased |
| 2026-10-01 | Pay system reform (not a percentage increase); logistics yölisä 4,40 → 5,30 €/h; double Sunday-night supplement for logistics removed |
| 2027-05-01 | +2,4 %; provision fixed component +57 € (0,36 €/h); supplements not increased |

Next scheduled increase after 2026-12-03: **2027-05-01, +2,4 %**, provided the final year is not terminated.

### Where published
- PAM full TES text (PDF): https://www.pam.fi/wp-content/uploads/2025/05/Kaupan_TES_2025_PAM.pdf [VERIFIED exists; cover reads 1.2.2025–31.1.2028]
- PAM pocket TES with pay tables (PDF): https://www.pam.fi/wp-content/uploads/2025/08/Taskutes_Kauppa_suomi.pdf [VERIFIED]
- PAM palkankorotusohje (PDF): https://pam.fi/wp-content/uploads/2025/03/Kaupan-palkankorotusohje-vuosille-2025-2028.pdf [VERIFIED]
- Kaupan liitto palkankorotusohje (PDF via download link): https://kauppa.fi/lataa/637035 [VERIFIED]
- Kaupan liitto + PAM joint application guide for the new classification (14.4.2025): https://kauppa.fi/lataa/643405/ [VERIFIED]
- Kaupan liitto condensed guide on the 1.10.2026 pay system: https://kauppa.fi/lataa/642536/ [VERIFIED]
- Finlex (yleissitovuus copy): https://finlex.fi/api/media/collective-agreement-general-applicability-decision/677048/collectiveAgreement/Kaupan2502.pdf [VERIFIED exists]
- Swedish version: https://www.pam.fi/wp-content/uploads/2023/08/KaupanTES2025_SVE.pdf
- Format: all PDF. The pay tables are a **palkkaliite inside the TES** (palkkaliite §7 "Palkkaryhmät 1.10.2026 alkaen", p.189; "Lisät 1.5.2022 alkaen", p.210, per the TES table of contents). The same tables are repeated in the separate Taskutes and palkankorotusohje PDFs. No xlsx found.

### Pay modifiers [VERIFIED unless marked]
- **Regions:** "Helsinki, Espoo, Kauniainen, Vantaa" (PKS) vs "Muu Suomi". There is no kalleusluokka beyond this split.
- **Pay groups:** A, B, C, D. From **1.10.2026** a single classification applies to all professional groups except service station and logistics workers: ammattitehtävä = **B**, vaativa ammattitehtävä = **C**, erityisammattitehtävä = **D**, ammatillinen asiantuntijatehtävä = sopimuspalkka (no table). Vastuulisä and myymälänhoitajan sijaisuuslisä are removed by 1.10.2026. The Taskutes still prints group A rows for 2026–2027. Whether A survives only for groups outside the reform is [UNVERIFIED].
- **Experience steps:** 2nd, 4th, 6th, 9th year. These were renamed from 1st/3rd/5th/8th from 1.2.2025. First-year rule: 85 % of the lowest table pay until one year of experience. School pupils: 70 % of the 2nd-year rate.
- **Monthly→hourly divisor: 160.** Kaupan liitto ohje §1.2.2 says hourly table rates are computed "jakamalla ne luvulla 160 (Kaupan työehtosopimuksen mukainen kuukausipalkan jakaja)" (https://kauppa.fi/lataa/637035). The TES §12 heading "Tuntipalkkajakaja" exists, but its body text was not readable. [VERIFIED via employer ohje]

### Pay tables (Taskutes Kauppa 08/2025), €/month (€/h)
Valid **1.8.2026–30.4.2027** (current on 2026-12-03):

| | 2. v | 4. v | 6. v | 9. v |
|---|---|---|---|---|
| PKS A | 2061 (12,88) | 2135 (13,34) | 2250* (14,06) | 2359 (14,74) |
| PKS B | 2185 (13,66) | 2267 (14,17) | 2395 (14,97) | 2502 (15,64) |
| PKS C | 2334 (14,59) | 2418 (15,11) | 2580 (16,13) | 2704 (16,90) |
| PKS D | 2458 (15,36) | 2550 (15,94) | 2721 (17,01) | 2928 (18,30) |
| Muu A | 1979 (12,37) | 2049 (12,81) | 2154 (13,46) | 2252 (14,08) |
| Muu B | 2101 (13,13) | 2180 (13,63) | 2290 (14,31) | 2389 (14,93) |
| Muu C | 2233 (13,96) | 2314 (14,46) | 2459 (15,37) | 2572 (16,08) |
| Muu D | 2354 (14,71) | 2465 (15,41) | 2591 (16,19) | 2775 (17,34) |

\* The text extraction read "2550". The hourly figure 14,06 × 160 = 2250, and 2195 × 1,025 ≈ 2250, so **2250** is almost certainly correct [DERIVED]. Check the PDF.
Cross-checks: Kaupan liitto's guide quotes muu Suomi B 4.v 2180, B 6.v 2290, C 4.v 2314, C 6.v 2459, and PKS C 6.v 2580, D 6.v 2721. These match the table. [VERIFIED]

Also present in the Taskutes: tables for 1.5.2025–31.7.2026 and 1.5.2027–31.1.2028 (e.g. PKS D 9.v 2857 → 2928 → 2998). [VERIFIED, see the PDF]

### Shift supplements (fixed €/h, unchanged 1.5.2022 → 2028) [VERIFIED]
| Group | Ilta | Yö | Lauantai | Notes |
|---|---|---|---|---|
| Myyjät PKS | 4,18 (Mon–Fri and Sun 18–24) | 6,28 (Mon–Sat 00–06) | 5,46 (Sat 13–24) | Sun evening Nov–Dec 8,36 |
| Myyjät muu | 4,00 | 6,01 | 5,27 | Sun evening Nov–Dec 8,00 |
| Logistiikka (both regions) | 3,73 weekday 18–22 / 7,47 Sun and holiday | 4,40 (Sun 8,79) until 30.9.2026; **5,30 every night from 1.10.2026** | 5,46 PKS / 5,27 muu | |
| Toimisto | 2,02 PKS / 1,89 muu; Sun 4,04 / 3,77 | – | – | |
| Huolto-/liikenneasema | figures garbled in the extraction (e.g. 1,06 (2,12), 1,86 (3,72), yö 3,51 / 3,72) | | | [UNVERIFIED] |

- **Sunday:** "Sunnuntaina tai kirkollisena juhla-, itsenäisyys- ja vapunpäivänä tehdystä työstä maksetaan kaksinkertainen palkka" (Taskutes) = +100 %.

### Working time [VERIFIED, Taskutes]
- Yleistyöaika-type model with a **tasoittumisjärjestelmä**, not jaksotyö: max 37,5 h/week and 9 h/day. Tasoittumisjakso is 2–26 weeks, or 27–52 weeks by local agreement; max 48 h/week during the jakso. Minimum shift 4 h.
- From 2025 reforms: a day off is any uninterrupted 24 h; 15 vapaapäiväyhdistelmät/year (Kaupan liitto summary).

---

## 2. MaRa TES: Matkailu-, ravintola- ja vapaa-ajan palveluita koskeva TES (PAM / MaRa)

### Period [VERIFIED]
- **validFrom 2025-04-01, validTo 2028-03-31.** The third year can be terminated, ending the agreement on 2027-03-31 (PAM EN page: https://www.pam.fi/en/tes/collective-agreement-hotel-restaurant-leisure/).

### Pay increases [VERIFIED] (PAM EN page; WageIndicator summary https://wageindicator.org/ai/work/collective-bargaining-agreement/updates/2025/finland-new-agreement-for-hospitality-sector-april-30-2025/)
| Date | Increase |
|---|---|
| 2025-09-01 | +2,5 % (table and individual pay) |
| 2026-06-01 | +2,9 % |
| 2027-07-01 | +2,4 % (total 7,8 %) |

Next increase after 2026-12-03: **2027-07-01, +2,4 %**, if the agreement is not terminated.

### Where published (PAM)
- Pay tables, separate PDFs per date:
  - https://www.pam.fi/wp-content/uploads/2025/04/marava_palkat_tyontekijat_01092025.pdf
  - https://www.pam.fi/wp-content/uploads/2025/04/marava_palkat_tyontekijat_01062026.pdf [VERIFIED content]
  - https://www.pam.fi/wp-content/uploads/2025/04/marava_palkat_tyontekijat_01072027.pdf
- Taskutes MaRaVa (06/2026, both future tables plus supplements): https://www.pam.fi/wp-content/uploads/2026/06/Taskutes_MaRaVa_suomi.pdf [VERIFIED]
- English full TES (web/HTML): https://www.pam.fi/en/tes/collective-agreement-hotel-restaurant-leisure/taysi/collective-agreement-for-the-hotel-and-restaurant-industry/ [VERIFIED]
- English PDF: https://www.pam.fi/wp-content/uploads/2023/08/Collectiveagreement_hotel_restaurant_leisureindustry2025-2028_employees.pdf
- Finlex (Finnish, yleissitovuus): https://www.finlex.fi/api/media/collective-agreement-general-applicability-decision/682851/collectiveAgreement/Matkailutyont2504.pdf
- Employer-side (mara.fi) publication URL: **not found** [UNVERIFIED]
- Format: PDF plus an HTML web version (EN). The pay table **is a separate document** (one PDF per validity date).

### Pay modifiers [VERIFIED]
- **No regional split** (no PKS / kalleusluokka).
- Worker pay groups **1–5**; supervisor groups 1–6; office T1–T4; service station roles; headwaiter table (base for anniskelun edustajan lisä).
- **Experience steps:** 0–2 v, yli 2 v, yli 5 v, yli 10 v. One year counts if the average is ≥ 60 h per 3 weeks, otherwise two years. Trainees get 80 % of the 0–2 v rate.
- **Divisor:** "The hourly wages are obtained by dividing the monthly wages by **159**" (cl. 13). Special divisors: **127** for regular night work (cl. 12.4) and **149** for three-shift-equivalent work (cl. 12.5).

### Workers' table 1.6.2026 (current), €/month (€/h) [VERIFIED]
| Group | 0–2 v | >2 v | >5 v | >10 v |
|---|---|---|---|---|
| 1 | 1903 (11,97) | 1953 (12,28) | 2001 (12,58) | 2053 (12,91) |
| 2 | 1942 (12,21) | 1989 (12,51) | 2062 (12,97) | 2160 (13,58) |
| 3 | 2063 (12,97) | 2124 (13,36) | 2184 (13,74) | 2279 (14,33) |
| 4 | 2179 (13,70) | 2239 (14,08) | 2307 (14,51) | 2392 (15,04) |
| 5 | 2275 (14,31) | 2326 (14,63) | 2384 (14,99) | 2453 (15,43) |

The 1.7.2027 table is in the Taskutes (group 1 0–2 v 1949 (12,26) … group 5 >10 v 2512 (15,80)).

### Shift supplements [VERIFIED]
- **Iltalisä 18–24: 1,40 €/h** (from 1.9.2025; 1,43 from 1.7.2027)
- **Yölisä 24–06: 2,37 €/h** (from 1.9.2025; 2,43 from 1.7.2027)
- **No lauantailisä.**
- **Sunnuntai/pyhä +100 %**, applied to the base wage and to the evening and night supplements (cl. 17.1).
- Aattolisä: +50 % after 15:00 on holiday eves (New Year's Eve, Easter Saturday, May Day eve, Midsummer Eve, Christmas Eve). Not paid if the eve falls on a Sunday. The source text was in the supervisors' section; that it applies identically to workers is [UNVERIFIED].
- Grocery shop (päivittäistavarakauppa) supplements: 1,86 €/h weekdays 18–24; 3,72 €/h Sun/holiday 18–24; 3,72 €/h 00–06.
- Note: a 2026 blog (shifta.fi) quotes 1,43 / 2,43 as current. Those rates only start on 1.7.2027.

### Working time [VERIFIED]
- Periodic model: regular hours **112,5 h per 3 weeks**. Averaging over up to 6 three-week periods (max 130 h per period), or up to 9 by local agreement (max 136 h). A working-time bank allows max 150 h per period.
- Overtime: 50 % after 120 h per 3 weeks for the first 18 h; 100 % above 138 h and on weekly rest days and Sundays (Taskutes).

---

## 3. Social and health care sector: which agreements exist in 2026

There is **no single unified private "Sosiaali- ja terveyspalvelualan TES"** in 2026. Hyvinvointiala HALI has two separate private agreements: Yksityisen sosiaalipalvelualan TES and Terveyspalvelualan TES (TPTES), both renewed in 2026. The public sector (hyvinvointialueet, KT = Kunta- ja hyvinvointialueiden työnantajat) has **SOTE-sopimus** and **HYVTES**. [VERIFIED by the sources below]

### 3a. Yksityisen sosiaalipalvelualan TES (Hali / Sote ry, JHL, Talentia, Salli)
- **Period: 2026-01-01 – 2028-04-30.** Terminable effective 2027-04-30 with notice by 2027-01-31 [VERIFIED] (ERTO summary: https://www.erto.fi/hubfs/Erto/d_Ty%C3%B6ehtosopimukset%20ja%20palkkasuositukset/Ty%C3%B6ehtosopimukset/Yksityinen%20sosiaalipalveluala/Kooste_yksityisen_sosiaalipalvelualan_neuvottelutuloksesta_27.2.2026.pdf)
- **Increases:** 2026-09-01 +2,7 % general and table, plus table minimums +0,5 % (groups A, C–F) / +0,4 % (group B). Palveluslisät harmonised to ≥3 % after 5 v, ≥6 % after 8 v, ≥9,1 % after 11 v. **2027-09-01 +2,7 %**. Total 6,1 %. [VERIFIED, ERTO]
- **Text:** Hali PDF https://www.hyvinvointiala.fi/wp-content/uploads/2026/04/tes_yksityinensosiaalipalveluala_2026-2028-web.pdf; JHL PDF https://www.jhl.fi/app/uploads/2026/04/TES-Yksityinen-Sosiaalipalveluala2026-2028-tulostettava.pdf; Finlex https://www.finlex.fi/api/media/collective-agreement-general-applicability-decision/922298/collectiveAgreement/Yksosala2601.pdf. Pay tables (G-palkkataulukot dated 1.8.2025 / 1.9.2026 / 1.9.2027) are an annex **inside** the TES PDF. Euro values were not extracted [UNVERIFIED].
- **Modifiers:** palkkaryhmät (A–F); palveluslisät (%); **paikkakuntakalleusluokittelu** (Palkkasopimus §2; its content was not extracted [UNVERIFIED]); kielilisä 27–54 €/month from 1.9.2026.
- **Supplements** [VERIFIED, JHL PDF + https://wageindicator.org/fi-fi/ai/tyoskentele-suomessa/tyoehtosopimus/tes-yksityinensosiaalipalveluala-2026-2028/]: lauantai **+25 %** 06–20; ilta **+15 %** 18–21; yö **+30 %** 21–06 (**+40 % in jaksotyö**); sunnuntai **+100 %**, also 20–24 on the day before listed holidays. Calculated from the unraised basic hourly wage.
- **Working time:** yleistyöaika 8 h/day and 38 h 20 min/week (or 40 h with annual reduction); toimistotyö 37,5 h; **jaksotyö** 38 h 20 min/week avg over 3–6 week periods.
- **Divisor:** **163** (38 h 20 min), **160** (37,5 h office), **153** (36 h 15 min office); pro rata for part-time.

### 3b. Terveyspalvelualan TES, TPTES (Hali / Sote ry = Tehy, SuPer, Erto)
- **Period: 2026-05-01 – 2028-04-30.** Terminable effective 2027-04-30 with notice by 2027-02-28 [VERIFIED] (Hali/STT release 12.5.2026: https://www.sttinfo.fi/tiedote/72037795/uusi-terveyspalvelualan-tyoehtosopimus-hyvaksytty?publisherId=1794385; SuPer summary: https://www.superliitto.fi/wp-content/uploads/2026/05/TPTES-sopimusratkaisu-12052026-I.pdf)
- **Increases** [VERIFIED, SuPer + Tehy https://www.tehy.fi/en/bulletin/new-collective-agreement-brings-improvements-working-conditions-healthcare-services]: 2026-09-01 +2,22 % general and table, plus +0,7 % table for **VR 3** (lähihoitajat); 2026-12-01 local pool 0,6 % plus a 183 € one-off; **2027-08-01 +2,0 %** plus 0,4 % local pool.
- **Text:** Tehy page https://www.tehy.fi/fi/tyoelamaopas/tyoehtosopimukset/tptes-terveyspalvelualan-tyoehtosopimus (the 2026–2028 PDF URL was not found [UNVERIFIED]). Previous text (2024–2026) on Finlex: https://finlex.fi/api/media/collective-agreement-general-applicability-decision/542995/collectiveAgreement/TervpalSote2405.pdf
- **Modifiers** (from the 2024–26 text): vaativuusryhmät (VR), erityistekijälisät, palvelusvuodet, paikkakuntakalleusluokittelu. A new "laaja-alainen monivastuu" factor is added in 2026.
- **Supplements** (2024–26 text; assumed unchanged in 2026 except the flex-time clause) [VERIFIED for 2024–26, UNVERIFIED for 2026–28]: ilta **15 %** 18–22; yö **35 %** 22–07 (**45 % jaksotyö**); lauantai **20 %** 07–18 (100 % on Christmas Eve, Midsummer Eve and Easter Saturday 00–18); sunnuntai **+100 %**, with Sunday starting Sat/eve 18:00.
- **Working time:** 38 h 15 min/week; office 37 h 30 min; jaksotyö 114 h 45 min per 3 weeks.
- **Divisor:** general divisor in Palkkasopimus §20, not extracted [UNVERIFIED]. The value 162 appears in §6(7) for a special case.

### 3c. SOTE-sopimus (public; KT / JUKO, JAU, SOTE ry): hyvinvointialueet
- **Period: 2025-05-01 – 2028-02-29** [VERIFIED] (JHL presentation https://www.jhl.fi/app/uploads/2025/05/7.6-SOTE-sopimus-2025-2028-esittely.pdf; KT akp https://www.kt.fi/sites/default/files/media/document/yleiskirje2516vt-liite1-akp-SOTE-sopimus-2025-2028_1.pdf)
- **Increases** [VERIFIED, JHL news https://www.jhl.fi/en/news/the-new-sote-agreement-general-level-pay-increases-plus-continuation-of-the-pay-programme/]: 2025-10-01 +53 € / min 2,5 %; 2025-11-01 delayed 2 % local pool; 2026-08-01 +2,27 %; 2026-10-01 0,2 % local + 0,4 % palkkaohjelma; **2027-04-01 +2,0 % + 0,4 % local + 0,4 % ohjelma**; 2028-02-01 1,0 % ohjelma. The postponed local pool is compensated by a 2 % supplement paid by 1.10.2026 (SuPer: https://www.superliitto.fi/?p=24465).
- **Text (HTML):** KT web edition, e.g. https://www.kt.fi/sopimukset/sote/2026-2028/tyoaika/saannollisen-tyoajan-ylittaminen-ja-tyoaikakorvaukset (breadcrumb says 2026–2028 while the title says 2025–2028). Pay is set by palkkaliitteet 1–5 (hinnoittelutunnukset, minimum task pay) inside the agreement. Format: HTML plus PDF annexes.
- **Modifiers:** tehtäväkohtainen palkka by hinnoittelutunnus; henkilökohtainen lisä; **työkokemuslisä 3 % after 5 v, 8 % after 10 v**; no regional split. [VERIFIED, WageIndicator summary of the SOTE text: https://wageindicator.org/fi-fi/ai/tyoskentele-suomessa/tyoehtosopimus/sosiaali-ja-terveydenhuollon-henkiloston-tyo-ja-virkaehtosopimuksen-2025-2028/]
- **Supplements** [VERIFIED, KT page above]: ilta **15 %** 18–22; yö **30 %** 22–07 (yleistyöaika) / **40 %** (jaksotyö); lauantai **20 %** 06–18; sunnuntai **+100 %** (extra unraised hourly wage) on Sun/holidays and Sat 18–24. All calculated from the unraised hourly wage.
- **Divisor:** **152** (§8 working time, 36 h 15 min) or **163** (§7 / §9: yleistyöaika 38 h 15 min, jaksotyö); pro rata for part-time.
- Working time: §7 yleistyöaika, §8 toimistotyöaika, §9 jaksotyö; a 6-week jakso up to 229 h 30 min is now possible; night-work 36 h/week trial 1.6.2026–31.10.2027.

### 3d. HYVTES (Hyvinvointialan yleinen virka- ja työehtosopimus; public, non-SOTE staff)
- **Period 2025-05-01 – 2028-02-29.** Same increase calendar as SOTE (2,5 % / 53 € on 1.10.2025; 2,27 % on 1.8.2026; 0,2 % + 0,4 % on 1.10.2026; 2,0 % + 0,4 % + 0,4 % on 1.4.2027; 1,0 % on 1.2.2028). [VERIFIED, JHL HYVTES presentation: https://www.jhl.fi/app/uploads/2025/05/7.5-HYVTES-2025_2028-esittely.pdf; KT apk: https://www.kt.fi/sites/default/files/media/document/yleiskirje2514hs-liite1-apk-HYVTES-2025-2028.pdf]
- Postponed local pool compensated with a 1 % supplement (SuPer link above).
- HYVTES supplements were not researched. Likely KVTES-style percentages [UNVERIFIED]. Lower priority for Kilahti, since care shift workers are mostly on SOTE-sopimus.

---

## 4. Kiinteistöpalvelualan TES (PAM / Kiinteistötyönantajat)

- **Period: 2025-04-01 – 2028-03-31** [VERIFIED] (Finlex: https://www.finlex.fi/api/media/collective-agreement-general-applicability-decision/1154457/collectiveAgreement/Kiinteist%C3%B6palveluala2504.pdf; Taskutes: https://www.pam.fi/wp-content/uploads/2025/09/Taskutes_Kiinteistopalveluala_suomi.pdf)
- **Increases:** the documents give table dates, not percentages. Tables take effect 1.8.2025, **1.8.2026** and **1.7.2027** [VERIFIED]. Implied raises are ~2,6 % (2025), ~2,6–2,7 % (2026) and ~2,4 % (2027) [DERIVED].
- **Where published:** PAM full TES PDF https://www.pam.fi/wp-content/uploads/2023/05/KipaTES_2025_PAM.pdf; English https://www.pam.fi/wp-content/uploads/2025/11/KipaTES_2025_PAM_web_ENG.pdf; text changes https://pam.fi/wp-content/uploads/2025/04/Tekstimuutokset_kiinteistopalveluala_2025.pdf; Taskutes (tables on pp. 31–33). The pay table is **inside the TES / Taskutes**; no separate table PDF found. The Kiinteistötyönantajat URL was not found [UNVERIFIED].
- **Modifiers:** **10 pay groups** by job-demand points (group 1 = harjoittelija; 2: 17–20 p … 10: 59–69 p, method in liite 1). **No experience steps and no regional split** [VERIFIED].
- **Table 1.8.2026 (current), €/month (€/h)** [VERIFIED, Taskutes]: 1: 1824 (11,33) · 2: 2027 (12,59) · 3: 2128 (13,22) · 4: 2235 (13,88) · 5: 2347 (14,58) · 6: 2463 (15,30) · 7: 2563 (15,92) · 8: 2665 (16,55) · 9: 2772 (17,22) · 10: 2882 (17,90). (1.7.2027: 1868 … 2951.)
- **Divisor: 161** (hourly); daily 21,5 (§9.3) [VERIFIED].
- **Supplements** (§10.3) [VERIFIED]: iltatyö **0,73 €/h** 18–23; yötyö **1,36 €/h** 23–06; iltavuoro 0,73 / yövuoro 1,36 €/h for shift workers. The 2025 text changes **delete** the clause "Ilta-, yö- ja vuorolisät korotetaan kuten peruspalkkakin", so these amounts appear frozen for the period [VERIFIED deletion; the freeze is DERIVED].
- **Saturday** (§10.6): no general lauantailisä. +100 % on Midsummer Eve and Christmas Eve; +50 % on Saturdays of holiday weeks (New Year's Day, Epiphany, May Day, Ascension Day, Independence Day) and Easter Saturday. Not paid in continuous three-shift work.
- **Sunday** (§10.8): +100 % on Sundays and church holidays, May Day and Independence Day.
- **Working time:** yleistyöaika 7,5 h/day and 37,5 h/week (or 8 h / 40 h with lyhennys); averaging over 1–8 weeks, **up to 12 weeks from 1.1.2027**; max 5-day week. Arkipyhäkorvaus is replaced by a vuosivapaajärjestelmä from 1.1.2027 [VERIFIED].

---

## 5. Vartijoita koskeva TES / Vartiointialan TES (PAM / PALTA)

- **Period: 2025-04-01 – 2028-03-31**, signed 31.3.2025. Terminable effective 2027-03-31 with notice by 2027-01-31 [VERIFIED] (PAM PDF: https://www.pam.fi/wp-content/uploads/2023/05/TES_Vartiointiala_2025.pdf)
- **Increases** [VERIFIED]: 2025-08-01 +2,9 %; 2026-09-01 +2,5 %; **2027-07-01 +2,4 %** (only if not terminated). Ilta, yö and lauantai supplements rise by the same percentages.
- **Where published:** the PAM PDF above (pay tables **inside** the TES). Finlex previous: https://finlex.fi/api/media/collective-agreement-general-applicability-decision/551813/collectiveAgreement/Vartiointiala2304.pdf. A PALTA-hosted URL was not found [UNVERIFIED]. Format PDF.
- **Modifiers** [VERIFIED]: **regions PKS (Helsinki, Espoo, Vantaa, Kauniainen) vs muu Suomi**; vaativuustasot **I, II, III, IIIA, IV, IVA, V**; experience columns **perus / 2 v / 7 v** (taso I has only perus).
- **Table 1.9.2026 (current), €/month (€/h)**:

| Taso | PKS perus | PKS 2 v | PKS 7 v | Muu perus | Muu 2 v | Muu 7 v |
|---|---|---|---|---|---|---|
| I | 1974 (12,19) | – | – | 1907 (11,77) | – | – |
| II | 2064 (12,74) | 2139 (13,20) | 2217 (13,69) | 1997 (12,33) | 2072 (12,79) | 2142 (13,22) |
| III | 2175 (13,43) | 2254 (13,91) | 2333 (14,40) | 2103 (12,98) | 2182 (13,47) | 2255 (13,92) |
| IIIA | 2248 (13,88) | 2328 (14,37) | 2410 (14,88) | 2173 (13,41) | 2255 (13,92) | 2330 (14,38) |
| IV | 2320 (14,32) | 2404 (14,84) | 2486 (15,35) | 2243 (13,85) | 2326 (14,36) | 2407 (14,86) |
| IVA | 2410 (14,88) | 2498 (15,42) | 2582 (15,94) | 2288 (14,12) | 2373 (14,65) | 2456 (15,16) |
| V | 2500 (15,43) | 2592 (16,00) | 2682 (16,56) | 2418 (14,93) | 2509 (15,49) | 2595 (16,02) |

(1.8.2025 and 1.7.2027 tables are also in the PDF.)

- **Supplements, €/h** [VERIFIED]:

| | Window | 1.8.2025 | **1.9.2026** | 1.7.2027 |
|---|---|---|---|---|
| Iltatyölisä | 18–22 | 1,11 | **1,14** | 1,17 |
| Yötyölisä | 22–06 | 2,45 | **2,51** | 2,57 |
| Lauantaityölisä | Sat 00–24 | 2,18 | **2,23** | 2,28 |

  Lauantailisä stacks with ilta/yö (e.g. Sat night 4,74 €/h in 2026). It is not paid on days that carry a ≥ 50 % premium.
- **Sunday/holiday** (§30): +100 % from 00:00 on Sundays, church holidays, Independence Day, Midsummer Eve and Christmas Eve. +50 % on Easter Saturday, Independence Day eve, May Day eve and New Year's Eve (150 % if the eve falls on a Sunday).
- **Working time:** **jaksotyö, 120 h per 3 weeks** for monthly-paid staff. Two consecutive periods may total 240 h with max 128 h in one. Monthly-paid status requires an average of ≥ 112 h 30 min per 3 weeks. Overtime: over 120 h per 3 weeks, first 18 h at 50 %, then 100 %.
- **Divisor: 162** (perustuntipalkka; also the basis for overtime and Sunday pay) [VERIFIED].

---

## Open items / to verify next
1. Kaupan TES: whether either party terminated the final year (deadline effective 31.1.2027); the PKS A 6.v figure (2250 vs 2550); whether group A remains after 1.10.2026; the huoltoasema supplements.
2. MaRa: employer-side (mara.fi) publication URL; aattolisä wording in the workers' (not supervisors') text.
3. Yksityinen sosiaalipalveluala: G-table euro values and the kalleusluokka rules (palkkasopimus §2).
4. TPTES 2026–2028: final PDF URL, palkkasopimus §20 divisor, and whether the supplement percentages changed.
5. Kiinteistöpalvelu / Vartiointi: employer-side URLs (Kiinteistötyönantajat, PALTA).
6. All table numbers came through a PDF-to-text fetch tool. Check each figure against the PDF before writing JSON.

# Batch 4: Ammattiliitto Pro agreements

Pro's own agreement list (https://proliitto.fi/fi/tyo-ja-virkaehtosopimukset and its nine sector pages) was read on 2026-12-06. Every figure below comes from the text of Pro's per-agreement page (https://proliitto.fi/{agreement}-tes, sometimes the English version), read through a text converter. Those pages hold the agreement text, but some leave out annexes or stop part way through, so gaps are called out in each file's `sourceNote` and most files carry `dataQuality: "partial"`. Check every figure against the official PDF before release.

Common conventions in this batch:

- Pro agreements are white-collar (toimihenkilö) agreements, so file ids end in `-toimihenkilot-` when a worker agreement for the same sector already exists or could exist.
- Job titles are generic placeholders per pay group ("Toimihenkilö, vaativuusluokka 3").
- Service-year supplements (palvelusaikalisä) are added to the grade pay as experience tiers. Personal pay components (for example the 5 % minimum in Teknologiateollisuus or 3 % in Tallink Silja) are not included.
- When shift supplements depend on the monthly salary (salary bands), one band is used for every group; the file says which.
- When the page gave no clock hours for shift supplements, the agreement's non-shift windows (usually 18-22 / 22-06) are used.
- Sunday +100 % comes from the agreement where stated, otherwise from Työaikalaki 872/2019 § 20.

## Added (32)

| Agreement | id | Pay table used | Not verified / not modelled (main items) |
|---|---|---|---|
| Teknologiateollisuuden toimihenkilöt | teknologiateollisuus-toimihenkilot-tes-2026 | 1.3.2026, 37.5 h column | No supplements on the page (bonusRules empty); +5 % personal share; overtime, divisor, lomaraha assumed |
| Kemianalan toimihenkilöt | kemianala-toimihenkilot-tes-2026 | 1.4.2026 + service supplement | Overtime, lomaraha, sick pay not on the page |
| Elintarviketeollisuuden toimihenkilöt | elintarviketeollisuus-toimihenkilot-tes-2026 | 1.9.2026 + service supplement | Shift supplement from the lowest salary band; clock hours, overtime, lomaraha assumed |
| Energiateollisuuden toimihenkilöt | energiateollisuus-toimihenkilot-tes-2026 | 1.6.2026 | Supplement base is monthly / 146 in the TES (engine uses 160) |
| Pahvin- ja paperinjalostusala | pahvin-paperinjalostus-toimihenkilot-tes-2026 | 1.5.2026 + service supplement | Clock hours, lomaraha, sick pay |
| Puusepänteollisuus | puusepanteollisuus-toimihenkilot-tes-2026 | 1.7.2026 | Salary-band shift supplement (level A band); Saturday supplement |
| Hirsitaloteollisuus | hirsitaloteollisuus-toimihenkilot-tes-2026 | 1.6.2026 | Saturday supplement; lomaraha |
| Kumiteollisuuden toimihenkilöt | kumiteollisuus-toimihenkilot-tes-2026 | 1.4.2026 + service supplement | Working time, overtime, divisor taken from Kemianala |
| Lasikeraaminen teollisuus | lasikeraaminen-teollisuus-toimihenkilot-tes-2026 | 1.4.2026 + service supplement | Upper salary band supplement; rules taken from Kemianala |
| Kenkä-, nahka- ja kultaseppäteollisuus, harja- ja sivellinala | kenka-nahka-kultaseppateollisuus-toimihenkilot-tes-2026 | 1.4.2026 + service supplement | Rules taken from Kemianala |
| Tekstiili- ja muotiala | tekstiili-muotiala-toimihenkilot-tes-2026 | 1.6.2026 (system 1a) | No supplements on the page; overtime, divisor, lomaraha assumed |
| Rakennusaine- ja betoniteollisuus | rakennusaine-betoniteollisuus-toimihenkilot-tes-2026 | 1.9.2026 + service supplement | Lomaraha |
| Talotekniikka-ala | talotekniikka-toimihenkilot-tes-2026 | 1.7.2026 | Saturday overtime |
| ICT-ala | ict-ala-toimihenkilot-tes-2026 | 1.7.2026, PKS / muu Suomi | +3 % / +5 % experience levels; Tietoala table |
| Viestintäalan toimihenkilöt | viestintaala-toimihenkilot-tes-2026 | 1.11.2026 | Units of supplements not printed (EUR/h assumed); 5 % experience component |
| Viestintäalan tekniset toimihenkilöt | viestintaala-tekniset-toimihenkilot-tes-2026 | 1.11.2026 | Rates equal the toimihenkilö table (check); no supplements |
| Rahoitusala | rahoitusala-tes-2026 | 1.1.2026, PKS / muu Suomi | Column labels looked swapped; Liite 5 Saturday rules |
| Vakuutusala | vakuutusala-tes-2026 | 1.1.2026 office staff, PKS / muu Suomi | Field staff; sick pay |
| Luottotieto- ja perintäala | luottotieto-perintaala-tes-2026 | 1.6.2026 with experience classes | Rules from the expired 2023-2025 text |
| Taloushallintoala | taloushallintoala-tes-2026 | 1.3.2026, PKS / muu Suomi, +5 % after 5 years | No supplements on the page |
| Kiinteistöalan toimihenkilöt | kiinteistoala-toimihenkilot-tes-2026 | 1.6.2026 | Supplements use 1.7.2025 amounts |
| Lentoliikenteen toimihenkilöt | lentoliikenne-toimihenkilot-tes-2026 | 1.5.2026 | Sick pay table garbled; lomaraha |
| Paltan toimihenkilöt | palta-toimihenkilot-tes-2026 | 1.6.2026 | Overtime, lomaraha, sick pay, divisor |
| Neuvonta-ala | neuvonta-ala-tes-2026 | 1.5.2026 | No supplements on the page |
| Alko Oy | alko-toimihenkilot-tes-2026 | 1.6.2026 office groups | Store supervisors; sick pay |
| Finnair (toimihenkilöt) | finnair-toimihenkilot-tes-2026 | 1.5.2026 | Technical staff; overtime, lomaraha |
| Veikkaus Oy | veikkaus-toimihenkilot-tes-2026 | 1.5.2026 | Shift-work overtime |
| Tallink Silja | tallink-silja-toimihenkilot-tes-2026 | 1.6.2026 + service supplement | Personal component; lomaraha |
| Kojamo Oyj | kojamo-toimihenkilot-tes-2026 | 1.4.2026 range minimums, PKS / muu Suomi | No supplements in the agreement |
| Fiskars Finland | fiskars-toimihenkilot-tes-2026 | 1.4.2026 + service supplement | Overtime, lomaraha, sick pay |
| Danske Bank | danske-bank-tes-2025 | 1.4.2025 (only table on the page) | 2026 raises not applied; groups 30-50 |
| Silta Oy | silta-toimihenkilot-tes-2026 | 1.5.2026 range minimums | Saturday clock hours |

## Already in the repo (skipped as duplicates)

| Agreement | Existing file |
|---|---|
| Hammaslaboratorioala | hammaslaboratorioala-tes-2026 (Pro) |
| Yksityinen sosiaalipalveluala | yksityinen-sosiaalipalveluala-tes-2026 (same agreement; Pro signs through Sosiaalipalvelualan allianssi Salli) |

## Not added

| Agreement | Reason |
|---|---|
| Suunnittelu- ja konsulttiala | Individual pay system, no minimum table in the agreement (Liite 2 not in the page text) |
| Yksityinen laboratorioala | Pay table annex (Taulukkopalkat) not in the page text, as in batch 3 |
| Rakennusalan toimihenkilöt | Pay system annex not in the page text |
| Autoala (toimihenkilöt) | Pay group tables (Liitteet 1-3) not in the page text |
| Ahtausalan toimihenkilöt, Ahtausalan tekniset toimihenkilöt | Pay tables are in a pay annex not in the page text |
| Paltan erityisalat | Only percentage raises on the page, no amounts |
| Seminologit ja keinosiemennysasemat | Liite 1 pay table cut off in the page text |
| Yleisradion tekniset | Pay follows another agreement; no figures on the page |
| Kansallisgalleria | Pay system chapter not in the page text |
| Työeläkeasioiden muutoksenhakulautakunta | Pay table (Liite 1) not in the page text |
| Yliopistot | Pay tables (Liite 5) not in the page text; not shift work |
| Digita, Finnvera | Agreements on Pro's page ended 30.3.2026 and 28.2.2025 |
| Mekaaninen metsäteollisuus, paperiteollisuus | Company-level agreements only (Pro lists the companies in PDFs) |
| Valtio (state), Certia, Millog, TAY-Palvelut, Unigrafia, Helsingin yliopiston kiinteistöpalvelut | Public-sector or company agreements without a Pro page with figures |

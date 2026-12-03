# Yleissitovat työehtosopimukset (Finlex list) - PARTIAL

Compiled 2026-12-03. **The full list (~160) could NOT be retrieved.** See "What was and was not retrieved" at the bottom.

## A. Verified from Finlex (fetched pages)

Source: https://www.finlex.fi/fi/viranomaiset/tyoehtosopimukset (front page shows the latest decisions, updated 2.12.2026) and https://www.finlex.fi/en/authorities/collective-agreements

| Shift relevance | Finnish name | Parties / union | Sector | Decision / validity shown | Source |
|---|---|---|---|---|---|
| high | Ensihoitopalvelualan työehtosopimus | not shown on list page (likely Hyvinvointiala HALI / Tehy, Super etc.) | Emergency medical services | decision 19.10.2026, no. 13/2026; PDF title says 1.5.2026-30.4.2028 | finlex front page; search hit for Ensihoitopalveluala2605.pdf |
| high | Yksityisen sosiaalipalvelualan työehtosopimus | not shown | Private social services | decision 17.8.2026, 11/2026 | finlex front page |
| high | Yksityisen varhaiskasvatusalan työehtosopimus | not shown | Private early childhood education | listed on EN page, date not shown | finlex EN page |
| med | Rahoitusalan työehtosopimus | not shown (Finanssiala / Pro, JHL...) | Financial sector | decision 21.5.2026, 10/2026 | finlex front page |
| med | Tekstiilihuoltoalan toimihenkilöitä koskeva työehtosopimus | not shown | Textile care, white-collar | decision 21.5.2026, 9/2026 | finlex front page |
| low | Vakuutusalan työehto- ja palkkasopimukset | not shown | Insurance | decision 23.3.2026, 8/2026 | finlex front page |
| low | Losseja koskeva työehtosopimus | not shown | Ferries/lighterage (my reading, unconfirmed) | 7/2025, page dated 10.11.2025 | https://www.finlex.fi/fi/viranomaiset/tyoehtosopimukset/2025/9 |

(The five "keskusjärjestösopimukset" on Finlex are recommendations/statistics agreements, not generally binding TES, and are excluded.)

## B. UNVERIFIED candidate list (from my general knowledge, NOT fetched)

These are sectors that I believe have a generally binding TES. Names, parties and validity are NOT confirmed against Finlex; verify before use. Sorted by shift relevance.

| Shift relevance | Candidate TES (Finnish) | Likely parties | Sector |
|---|---|---|---|
| high | Terveyspalvelualan työehtosopimus | Hyvinvointiala HALI - Tehy/Super/JHL | Private health care |
| high | Kaupan alan työehtosopimus (vähittäiskauppa) | PAM - Kaupan liitto | Retail |
| high | Kaupan alan tukku- ja agentuuri -TES | PAM - Kaupan liitto | Wholesale |
| high | Palvelualojen työnantajat PALTA / Matkailu-, ravintola- ja vapaa-ajan palvelut (MaRa) -TES | PAM - Palta/MaRa | Hotels, restaurants |
| high | Turvallisuusalan työehtosopimus | PAM - Palta | Security guards |
| high | Siivousalan työehtosopimus | PAM - Palta | Cleaning |
| high | Kiinteistöpalvelualan TES | PAM - Palta | Property services |
| high | Tieliikenteen työehtosopimus (kuorma-auto/linja-auto) | AKT - Logistiikkayritykset | Road transport |
| high | Satamien työehtosopimus | AKT - Satamaliitto | Ports |
| high | Ilmailualan / lentoasema- ja maapalvelu TES | IAU, Palta | Aviation ground handling |
| high | Paperiteollisuuden / Metsäteollisuus TES | Paperiliitto - Metsäteollisuus | Pulp and paper (continuous shift) |
| high | Kemianteollisuuden TES | Teollisuusliitto - Kemianteollisuus | Chemicals |
| high | Teknologiateollisuuden TES | Teollisuusliitto - Teknologiateollisuus | Tech industry |
| high | Elintarviketeollisuuden TES | Elintarviketyöläisten liitto / Teollisuusliitto - Elintarviketeollisuusliitto | Food industry |
| high | Sähköalan TES, Energia-ala | Sähköliitto/Teollisuusliitto - Energiateollisuus | Energy |
| high | Autoalan TES | AKT - Autoliikkeiden Keskusliitto | Car trade |
| med | Rakennusalan TES (ja Maanrakennus) | Rakennusliitto - RT | Construction |
| med | Leipomoalan TES | Elintarviketyöläisten liitto | Bakeries |
| med | Taksiliikenne | AKT | Taxi |
| med | Kauppa- ja toimistotyö, Puhelinpalvelu, Viestintäala TES | various | Offices, media |
| low | Toimihenkilö- / johtajasopimukset muilla aloilla | Pro, Ylemmät, JHL | Various |
| low | Hirsitalo-, Rakennustuoteteollisuus -TES (sample PDFs seen in search: Hirsitalo2203.pdf, Rakennustuoteteollisuus2203.pdf) | Puuliitto / Teollisuusliitto | Wood, building products |

## What was and was not retrieved

- Retrieved: the latest ~5 decisions of 2026 (and one of 2025) from Finlex pages above. Parties and validity dates mostly not shown on the list pages.
- Not retrieved: the full list. Finlex alphabetical (`.../tyoehtosopimukset/aakkosittain/A`) and year pages (`.../2025`) render the list dynamically; WebFetch saw only navigation. Letters available: A B E F G H I J K L M N O P R S T U V Y Ä Ö.
- `https://opendata.finlex.fi/finlex/avoindata/v1` (and the collective-agreement-general-applicability-decision endpoint): fetch failed (client error), likely blocked or needs exact path/headers. Not accessible from this tool.
- Committee list https://tyoehtosopimuksenyleissitovuudenvahvistamislautakunta.fi/tes-luettelo (ended agreements): fetch failed.
- https://www.tyohakuapu.fi/tes: fetch failed. https://stm.fi/en/generally-applicable-collective-agreements: no agreement names. tyosuojelu.fi had no list page surfaced by search.
- Result: ~7 verified of ~160; section B is memory-based and unverified. Shift relevance scores are my guesses.

## Suggested next step
Fetch Finlex alphabetical pages in a real browser (claude-in-chrome / built-in browser tools) or from a machine with the open data API reachable, e.g. `https://opendata.finlex.fi/finlex/avoindata/v1/collective-agreement-general-applicability-decision` (path unverified; check the API docs at https://opendata.finlex.fi/finlex/avoindata/swagger-ui).

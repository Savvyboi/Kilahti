# Batch 4: SOTE-sopimus update, KVTES, Posti (VVL-TES)

All three files are marked `dataQuality: "partial"`. Full sources and caveats are in each file's `sourceNote`.

| Agreement | File | Pay data | Source | Open points |
|---|---|---|---|---|
| SOTE-sopimus (wellbeing services counties) | sote-tes-2026 | Tasopalkat 1.10.2026, levels A-D per pay group (liitteet 1, 3, 4, 5); työkokemuslisä 3 % / 8 % after 5 / 10 years | kt.fi agreement pages, cross-checked with Tehy-lehti 10/2026 | Liite 2 (S2 erityisasiantuntijat, e.g. hoitotason ensihoitaja) not added. Aattokorvaus not modelled. Weekly overtime after 5 h at +100 % not modelled. Next raise 1.4.2027. |
| KVTES (municipalities) | kvtes-2026 | Tasopalkat 1.8.2026, levels A1-C1, shift-relevant groups of liitteet 2, 4, 5, 7 | kt.fi agreement pages | Office/ICT/management groups left out. Night 40 % in jaksotyö not modelled (30 % used). Vuorotyölisä and aattokorvaus not modelled. Next raise date not checked (validTo 2027-03-31 assumed). |
| Viestinvälitys- ja logistiikka-ala (Posti) | viestinvalitys-logistiikka-tes-2026 | Palkkaliitteet P, N, M of 1.2.2026, PKS and muu Suomi | PAU pay table PDFs, TES text from Palta / Finlex | Column-to-region mapping and kuljetustehtävä A/B/C to vehicle type are inferred. Palkkaliite D (newspaper delivery) not added. Warehouse Saturday rule (13-24, euro amount) not modelled. Sick pay not read. |

Each public-sector pay group is split into one entry per level, so the level picker in the profile shows, for example, "Terveydenhuollon asiantuntijatehtävät, taso B (S3TAT1B1)". Job titles sit on level A, the national minimum; a user placed on a higher level picks it from the level list.

Lomaraha: public-sector lomaraha is a percentage of monthly pay, not 50 % of holiday pay. The files keep 0.5 because the engine and tests expect it.

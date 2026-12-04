# Batch 3: transport (secondary-source retry)

| Agreement | id | Union | Validity | Not verified / not modelled |
|---|---|---|---|---|
| Rautatiealan TES (JHL/RT), palkkaliite 1 rautatieliikenteen työt | rautatieala-tes-2026 | JHL / Palta | 1.4.2025-31.3.2028 (table 1.7.2026) | Official JHL pay table read (groups 1-19, steps 0 and 3 y). Annexes 2-4 and VR supplementary TES not modelled; 7 y+ and Hko steps not modelled. Divisor 166.11 computed from 38 h 20 min week (not stated). Weekly hours, Saturday +25 % 06-18, Sunday double come from the older 2023-25 Finlex text. Night/evening supplements, overtime (statutory placeholder) not modelled. Job titles are generic per group. |
| Kaupan logistiikka (esihenkilöt, Finlex 8/2023) | kaupan-logistiikan-esihenkilot-tes-2026 | PAM / Kaupan liitto | 1.2.2025-31.1.2028 (table 1.8.2026-30.4.2027) | Supervisors only; the workers' agreement was not found. Monthly table read from Finlex text; period labels inferred from order. Experience mapping 0/2/4 y assumed. Evening/night/Sat/Sun supplements, overtime, divisor 160 and Sunday +100 % are copied from kaupan-tes-2026 as placeholders (text refers to Kaupan TES). Early work <06:00 +20 % modelled. |
| Viestinvälitys- ja logistiikka-alan TES (Posti) | skipped | PAU | 1.11.2025-31.10.2028 | Palkkaliitteet (N, C, Y, D, P, M) unreadable in both PAU PDF and bulletin. Only supplements (evening 20 %, night 30 %, Sat 25 %, Sun +100 %, divisor 163/160) and +2.9 % 1.2.2026 known; no base figures at all. |
| Ahtausalan TES | skipped | AKT / Satamaoperaattorit | 1.3.2025-29.2.2028 | Palkat section / annexes absent from Finlex text (both 2503 and a 2506 variant). No secondary source with figures found. Overtime (daily 2 h +50 %, weekly 8 h) seen in the Satama-text only. |
| Satama-alan TES | skipped | JHL / SMU / Palta | 1.4.2025-31.3.2028 (raises 2.3 % 1.8.2025, 2.3 % 1.7.2026, 2 % 1.7.2027 per JHL news) | The Finlex text (Satamaoperaatt2305, expired 31.5.2025) has no pay figures; no table found. |
| Lentoliikenteen palveluja koskeva TES | skipped | IAU / Palta | - | Only the 2023 Finlex text surfaced; no current pay table. |
| Taksiliikenteen TES | skipped | - | - | Finlex decision from 2001; no current text or table found by search. |
| Elintarvikealan automiesten TES | skipped | AKT | - | Only the 2020-2023 text with table to 1.10.2021 found (PKS/Muu Suomi, evening 15 %, night 25 %, divisor 160). Raises 2022-2026 unknown; refused to extrapolate. |
| Matkustamohenkilöstö (Finnair cabin crew) | skipped | SLSY | 22.5.2025-31.1.2028 | Appendix 2 pay tables not in the readable text. Known: divisor 115.5, OT +50 % for 26 h above 172 h/month, night 4 permille/h of minimum salary. No salary figures. |
| Kotimaan matkustaja-alusliikenne | skipped | SMU / Palta | - | Union pages carry no readable pay table; nothing verified. |
| Muuttopalvelualan TES | skipped | PAM | previous 2.5.2023-28.2.2025 | Only the 2023-2025 table (A/B/C 11.81/13.57/15.57 at 1.3.2024) found; successor agreement raises unknown. |
| Jakelua koskeva TES (Medialiitto/Teollisuusliitto) | skipped | Teollisuusliitto | 1.3.2025-29.2.2028 | Jakelu minimum wages only as percentage raises (2.5 % 1.7.2025, 2.9 % 1.6.2026), no base figures; only suorajakelu has euro minimums (8.56 €/h from 1.6.2026) and that is a different agreement. |

Notes: lomarahaRate 0.5 in both files (not verified for either TES). Both new files pass `tesSchema.test.ts`.

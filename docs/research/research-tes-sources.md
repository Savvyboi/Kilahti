# Where Finnish TES texts and pay tables are published, and how a crawler can ingest them

Research for **Kilahti**, a shift-work pay calculator and payslip checker. Research date: 2026-12-03.

**Markers**
- **[VERIFIED]**: confirmed in this session by fetching the cited URL (page, PDF, API response or robots.txt).
- **[VERIFIED-SEARCH]**: the URL or file exists according to search results, but its contents were not opened.
- **[UNVERIFIED]**: inference, or a claim no fetched source confirmed. Treat these as hypotheses.

Note: plain `curl` from the research container was blocked by the egress proxy (HTTP 403 on CONNECT). All checks went through the WebFetch tool. Kilahti's own crawler will run on a different network.

---

## 0. TL;DR for the crawler design

1. **Primary source: the Finlex open data REST API.** It exposes the generally binding collective agreements (yleissitovat TES) as the document type `collective-agreement-general-applicability-decision`. [VERIFIED]
   - Each record is Akoma Ntoso XML. It holds metadata (parties, signing date, validity start and end) and links to the **full agreement as a PDF**.
   - The PDFs include the pay tables (palkkataulukot) as annex pages.
   - No registration is needed. A `User-Agent` header is required.
   - No license is stated on the open data pages or in the API spec.
2. **Finlex only covers generally binding agreements**, about 160 in total.
   - Agreements without general binding status are not published there.
   - Public-sector agreements (KVTES, HYVTES, SOTE-sopimus, published by KT) and company-level agreements must come from union, employer or KT sites. [VERIFIED for the Finlex scope. The public-sector point is UNVERIFIED as a legal rule, but these documents come from kt.fi.]
3. **Finlex lags months behind.** Example: the private social services TES was signed 27.2.2026 and applies from 1.1.2026.
   - The general-applicability decision came on 17.8.2026. The XML manifestation is dated 17.11.2026.
   - The union (JHL) had a printable PDF online in April 2026.
   - **New pay rounds therefore appear on union and employer sites first.** [VERIFIED]
4. **Union sites publish more convenient pay-table files.** PAM, AKT and SuPer publish separate pay-table PDFs per effective date. PAM's commerce pay-increase guide holds tables for all three steps (2025, 2026, 2027) in one PDF. [VERIFIED]
5. **robots.txt does not block crawling on the sites checked.** Finlex blocks only `/_next/image`. PAM allows everything. kauppa.fi blocks only `/wp-admin/`. tehy.fi uses Drupal defaults that block admin and search paths. [VERIFIED]
6. **Copyright: a TES is a private agreement, not an official document under copyright act 9 §.**
   - The statutory exception covers laws, decisions and statements of authorities, not private agreements. The general-applicability *decision* itself is an authority decision. [VERIFIED statute text. The application to TES is UNVERIFIED and is our analysis.]
   - The law obliges the board to publish generally binding agreements free of charge on the public network. That is an access duty, not a license. [VERIFIED]
   - Safest approach: store **facts** (euro amounts, percentages, dates, rule parameters) with a source URL. Do not redistribute the PDFs or long verbatim passages. Get legal advice before shipping.
7. **Pay rounds:** the 2025 round produced mostly 2–3 year agreements (2025–2027/2028).
   - Increases come roughly annually, for example commerce on 1.5.2025, 1.8.2026 and 1.5.2027.
   - Several unions decided in 2026 not to use their option to end the agreement after two years.
   - The next round starts in late 2027 to early 2028. [VERIFIED]

---

## 1. Finlex: the database of generally binding TES and the open data API

### 1.1 What Finlex publishes
- **Scope.** Finlex publishes the generally binding collective agreements, the board's or Labour Court's decisions that are in force, and agreements between central labour market organisations. "Collective agreements that are not generally binding are not published." Expired agreements are not on the site; the page refers readers to the board. [VERIFIED] https://data.finlex.fi/en/authorities/collective-agreements/additional-information and https://www.finlex.fi/fi/viranomaiset/tyoehtosopimukset/lisatiedot
- **Who.** The Työehtosopimuksen yleissitovuuden vahvistamislautakunta (the board that confirms general applicability) works under the Ministry of Social Affairs and Health (STM); contact tyoehtosopimukset.stm(at)gov.fi. Finlex is owned by the Ministry of Justice and maintained by Oikeusrekisterikeskus (the Legal Register Centre). The footer says these bodies are "not responsible for any content other than their own." [VERIFIED] same URLs
- **Number of agreements.** About 160 generally binding agreements. [VERIFIED] https://tyosuojelu.fi/en/employment-relationship/collective-agreement
- **Publication duty.** Act 949/2011, amending 56/2001 §§ 1 and 14, requires the board to publish confirmed agreements "maksutta suomen- ja ruotsinkielisenä jokaisen saataville yleiseen tietoverkkoon" (free of charge, in Finnish and Swedish, on the public network). [VERIFIED] https://www.finlex.fi/api/media/statute/122142/mainPdf/main.pdf
  - Swedish versions are visible as `swe@` records in the API and as `...StmRuotsi....pdf` files, for example https://www.finlex.fi/api/media/collective-agreement-general-applicability-decision/670051/collectiveAgreement/KuormautoStmRuotsi2502.pdf [VERIFIED-SEARCH]
  - A duty for the signatory parties to deliver their agreement to the board within a set time was **not confirmed** in this research. [UNVERIFIED]
- **Web UI.**
  - Index at https://www.finlex.fi/fi/viranomaiset/tyoehtosopimukset, with year pages `/2026` … `/2019` and A–Ö letter pages. [VERIFIED]
  - Agreement pages use `/fi/viranomaiset/tyoehtosopimukset/{year}/{id}`. The year and id are a series id, not the decision number: decision 11/2026 lives at `/2020/19`. [VERIFIED]
  - The UI is a Next.js app that renders on the client. Year and letter pages returned **no entries** to a non-JS fetch, so **do not scrape the HTML UI; use the API.** [VERIFIED]
  - The index said it was last updated on 2.12.2026, so it is actively maintained. Recent decisions include 13/2026 (19.10.2026, ensihoitopalveluala) and 11/2026 (17.8.2026, yksityinen sosiaalipalveluala). [VERIFIED]

### 1.2 Finlex open data API
- **Overview.** The overview page is https://www.finlex.fi/fi/avoin-data and the quick guide is https://www.finlex.fi/en/open-data/integration-quick-guide. [VERIFIED]
  - Data comes through a REST API or as downloadable packages.
  - Format: **Akoma Ntoso XML** (Finlex's own adaptation). JSON is available for some endpoints, such as listings.
  - Base URL: `https://opendata.finlex.fi/finlex/avoindata/v1`. Swagger UI is at https://opendata.finlex.fi/swagger-ui/index.html and the OpenAPI spec at https://opendata.finlex.fi/v3/api-docs.
  - Since 19.3.2025, a document that exists as both XML and PDF is returned as XML. A PDF-only document returns XML metadata that points to the PDF.
  - Registration is not needed. "All endpoints require you to set 'User-Agent'-header."
  - TLS 1.2 or later is required. `Accept-Encoding: gzip` is recommended.
  - Usage may be throttled with **HTTP 429**. No numeric limits are published.
- **Pagination change.** Listing pagination moved to keyset paging (`lastSeen` plus `limit`), with `lastSeenModified` or `lastSeenDateIssued` needed when sorting by those fields. The overview page announced this as a breaking change. [VERIFIED]
- **Update speed.**
  - The REST API updates "with a small delay" after publication.
  - The downloadable packages update once a day.
  - A note dated 19.5.2026 mentions a 10-minute cache for new publications.
  - A 17.6.2025 change log entry added support for downloading TES attachment files. [VERIFIED] https://www.finlex.fi/fi/avoin-data
- **License.** **No license is stated** on the open data page, the quick guide, or the OpenAPI `info` block; CC BY 4.0 is not mentioned anywhere. [VERIFIED: absence on these pages] Check Finlex's terms page or email finlex-tuki(at)om.fi before relying on a license. [UNVERIFIED]
- **TES in the API.** [VERIFIED]
  - The document type is `doc/collective-agreement-general-applicability-decision`.
  - Listing endpoint: `GET /akn/fi/doc/collective-agreement-general-applicability-decision/list?format=json&limit=10`. It returns `{akn_uri, status}` entries, for example `.../2001/18/fin@` and `.../2001/18/swe@`.
  - Other query parameters in the spec: `lastSeen`, `lastSeenModified`, `lastSeenDateIssued`, `sortBy`, `startYear`, `endYear`, `publishedSince`, `dateIssued`, `langAndVersion`, `keyword`, `titleContains`, `documentNumber`, and more.
  - Two filtered calls (`startYear=2025` with `sortBy=dateIssued`, and `startYear=2025` alone) returned client errors. Use plain keyset paging, then filter locally. [VERIFIED that they failed; the cause is UNVERIFIED]
  - Document endpoint: `GET /akn/fi/doc/collective-agreement-general-applicability-decision/2020/19/fin@` returns Akoma Ntoso XML. [VERIFIED]
- **What the XML contains.** Checked on the record for yksityinen sosiaalipalveluala (private social services). [VERIFIED]
  - `docTitle`: "Yksityisen sosiaalipalvelualan työehtosopimus".
  - Decision 11/2026, case VN/19152/2026, `dateIssued` 2026-08-17, `dateSigned` 2026-02-27, `dateProduced` 2026-11-17.
  - Parties: Hyvinvointiala HALI ry on the employer side; JHL, Sote ry, Talentia and Salli on the employee side.
  - `<finlex:isUniversallyApplicable value="true"/>`.
  - `<finlex:collectiveAgreements>` lists the agreement versions with start and end dates and PDF references:
    - `collectiveAgreement/Yksosala2205.pdf` (1.5.2022–30.4.2024)
    - `Yksosala2305.pdf` (1.5.2023–31.12.2025)
    - `Yksosala2601.pdf` (1.1.2026–30.4.2028), with `<finlex:dateInForceEnd date="2028-04-30">`
  - The decision text is in `<mainBody>`. **The agreement text is not in the XML; it is only in the PDF.** The XML carries no rights metadata.
- **PDF endpoint.** `GET .../{year}/{number}/{lang}@/collectiveAgreement/{file}.pdf` (spec path 17: "Hae dokumentin työehtosopimustiedosto", fetch the document's TES file). [VERIFIED]
  - Example: https://opendata.finlex.fi/finlex/avoindata/v1/akn/fi/doc/collective-agreement-general-applicability-decision/2020/19/fin@/collectiveAgreement/Yksosala2601.pdf returned a text-based PDF of about 120 pages.
  - Its table of contents includes "Sosiaalipalvelualan palkkaryhmittely" (p. 57) and "Sosiaalipalvelualan G-palkkataulukot 1.8.2025, 1.9.2026 ja 1.9.2027" (p. 60).
  - **The pay tables are inside the PDF.** [VERIFIED from the table of contents. The table rows themselves were not extracted by the fetch tool.]
- **Public media URLs.** The same PDFs are also served from `https://www.finlex.fi/api/media/collective-agreement-general-applicability-decision/{mediaId}/collectiveAgreement/{File}.pdf`. Example: Kaupan2502.pdf at https://finlex.fi/api/media/collective-agreement-general-applicability-decision/670694/collectiveAgreement/Kaupan2502.pdf [VERIFIED]
  - That commerce TES (1.2.2025–31.1.2028) has a "Palkkaliite" (pay annex) from 1.5.2025, with pay-table sections for 1.5.2025–31.7.2026 (p. 201), 1.8.2026–30.4.2027 (p. 204) and 1.5.2027–31.1.2028 (p. 207). [VERIFIED]
- **File name pattern (inferred).** The pattern looks like `{SectorAbbrev}{YYMM}.pdf`, where YYMM is the agreement start: Kaupan2502 is February 2025, Yksosala2601 is January 2026, Matkailutyont2504 is April 2025. The `{mediaId}` is stable per agreement series, and new versions are added under it. [UNVERIFIED pattern; it is consistent with every example seen]
- **Lag (verified example).**
  - Signed 27.2.2026, in force 1.1.2026.
  - Union PDF online April 2026: https://www.jhl.fi/app/uploads/2026/04/TES-Yksityinen-Sosiaalipalveluala2026-2028-tulostettava.pdf [VERIFIED]
  - Board decision 17.8.2026; XML manifestation 17.11.2026.
  - **Expect about 3 to 9 months between signing and the Finlex record.** Generalised from one example, so UNVERIFIED as a general rule.
- **robots.txt** (https://www.finlex.fi/robots.txt): `User-Agent: *`, `Disallow: /_next/image`, `Sitemap: https://www.finlex.fi/sitemap.xml`. Nothing else is blocked. [VERIFIED] No robots.txt was fetched for opendata.finlex.fi.
- **Other host.** `data.finlex.fi` serves the same site, for example https://data.finlex.fi/en/authorities/collective-agreements. [VERIFIED-SEARCH]

---

## 2. Union and employer-federation sites

General pattern [VERIFIED across the examples below]:
- Unions run WordPress or Drupal sites with PDFs under `/wp-content/uploads/YYYY/MM/` or `/sites/default/files/`.
- Pay tables usually come as **separate PDFs per effective date**, plus "Taskutes" (pocket-TES summary) leaflets.
- **None of the checked pages had a reuse license.** Footers show "© PAM 2026" or nothing at all.
- No HTML pay tables were found on union sites. AKT puts the TES text itself in HTML.

### 2.1 PAM (commerce, hotel and restaurant, property services, security and other service sectors)
- **Commerce (Kaupan TES).** Full TES PDF: https://www.pam.fi/wp-content/uploads/2025/05/Kaupan_TES_2025_PAM.pdf [VERIFIED-SEARCH]
  - Pay-increase guide with **all pay tables**: https://pam.fi/wp-content/uploads/2025/03/Kaupan-palkankorotusohje-vuosille-2025-2028.pdf [VERIFIED]
  - Agreement period 1.2.2025–31.1.2028.
  - Increases: 2.9% from 1.5.2025, 2.5% from 1.8.2026, 2.4% from 1.5.2027.
  - Tables are split by pay group (A–D and others), region (Helsinki region vs rest of Finland) and years of experience. Example: group B, Helsinki region, 9th year = €2,441 / €2,502 / €2,562. Hourly pay = monthly pay / 160.
  - The logistics night supplement rises from €4.40 to €5.30 from 1.10.2026. Working-time supplements are otherwise not increased.
  - The guide has no copyright notice.
- **Hotel, restaurant and leisure (MaRaVa).** Page: https://www.pam.fi/en/tes/collective-agreement-hotel-restaurant-leisure/ [VERIFIED]
  - Separate pay-table PDFs: `marava_palkat_tyontekijat_01092025.pdf`, `..._01062026.pdf`, `..._01072027.pdf` under `/wp-content/uploads/2025/04/`.
  - English TES PDF, and Taskutes in English, Russian and Estonian.
  - Footer: "© PAM 2026". No terms of use.
- **Property services (KiPa).** https://www.pam.fi/wp-content/uploads/2023/05/KipaTES_2025_PAM.pdf and https://pam.fi/wp-content/uploads/2025/04/Tekstimuutokset_kiinteistopalveluala_2025.pdf [VERIFIED-SEARCH]
- **robots.txt** (https://www.pam.fi/robots.txt): Yoast block with `User-agent: *` and an empty `Disallow:`, so everything is allowed. Sitemap at `https://www.pam.fi/sitemap_index.xml`. [VERIFIED]

### 2.2 Kaupan liitto (Finnish Commerce Federation, employer side)
- Publishes joint documents through `kauppa.fi/lataa/{id}`. Example: https://kauppa.fi/lataa/643405/ holds the application guidelines for the new job-grading system, dated 14.4.2025, issued jointly by Kaupan liitto and PAM. [VERIFIED]
  - It points to the pay tables in the TES pay annex rather than reproducing them.
  - The new grading applies from 1.10.2026.
  - No copyright notice.
- **robots.txt** (https://kauppa.fi/robots.txt): `User-agent: *`, `Disallow: /wp-admin/`, `Allow: /wp-admin/admin-ajax.php`, plus three sitemaps (fi, sv, en). [VERIFIED]

### 2.3 Tehy, SuPer and JHL (health and social care)
- **Tehy.** Publishes summary PDFs of private-sector base pay, for example https://www.tehy.fi/system/files/mfiles/muu_dokumentti/yksityisen_sektorin_peruspalkat_id_18571.pdf [VERIFIED-SEARCH]
  - **robots.txt** (https://www.tehy.fi/robots.txt): Drupal default. Blocks `/core/`, `/profiles/` (assets allowed), admin, search, user and login paths, and two magazine sitemaps. Main sitemap at `https://www.tehy.fi/tehy_sitemap/sitemap.xml`. Content and `/system/files/` PDFs are not blocked. [VERIFIED]
- **SuPer.** TPTES page: https://www.superliitto.fi/en/working-life/employment/collective-agreements/tptes/ [VERIFIED]
  - Links to the TPTES 2024–2026 PDF, a 2025 pay-table PDF, and a pay-increase PDF.
  - The page describes the 2026–2028 agreement but does not link a PDF for it yet.
  - No terms or copyright statement.
  - Example file: https://superliitto.fi/wp-content/uploads/2025/01/TPTES-2024-2026.pdf [VERIFIED-SEARCH]
- **JHL.** Printable TES PDFs under `/app/uploads/YYYY/MM/`, for example the private social services TES 2026–2028 linked above. [VERIFIED] It contains a "G-palkkataulukot" section and no copyright notice.

### 2.4 Public sector: KT (Local and regional government employers)
- Public-sector agreements (KVTES, HYVTES, SOTE-sopimus, TS and others) are published as PDFs on kt.fi under `/sites/default/files/media/document/` [VERIFIED-SEARCH]:
  - https://www.kt.fi/sites/default/files/media/document/yleiskirje2515hs-liite1-akp-KVTES-2025-2028.pdf
  - https://www.kt.fi/sites/default/files/media/document/yleiskirje2516vt-liite1-akp-SOTE-sopimus-2025-2028_1.pdf
  - https://www.kt.fi/sites/default/files/media/document/yleiskirje2514hs-liite1-apk-HYVTES-2025-2028.pdf
- These are signing protocols and circular annexes. Many shift-working nurses and practical nurses fall under SOTE-sopimus or HYVTES, so **KT is an essential source.**
- Whether these agreements also appear on Finlex was not checked. They are not confirmed as generally binding, so probably not. [UNVERIFIED]

### 2.5 Teollisuusliitto and Teknologiateollisuus (technology industry)
- **Teollisuusliitto.** Full TES PDF: https://www.teollisuusliitto.fi/wp-content/uploads/2025/02/Teknologiateollisuuden-tyontekijoiden-tyoehtosopimus-2025-2027.pdf, plus "tes-info" slide decks. [VERIFIED-SEARCH]
- **Teknologiateollisuus** (employer side). PDFs sit under `teknologiateollisuus.fi/jasenille/wp-content/uploads/...` ("jasenille" means "for members"). They show up in search, for example https://teknologiateollisuus.fi/jasenille/wp-content/uploads/sites/1/2025/05/TES-tipal-2025-2027.pdf [VERIFIED-SEARCH]
  - **Caution:** a members-area path may be unintended exposure or have restricted terms. Do not crawl it; prefer the union copies or Finlex. [UNVERIFIED as to terms]
- **Agreement term.** The technology industry agreements run until 30.11.2027. In June 2026 the parties decided not to terminate them early. [VERIFIED] https://www.sttinfo.fi/tiedote/72134126/teknologiateollisuuden-tyoehtosopimukset-voimassa-sopimuskauden-loppuun-saakka?publisherId=69819544

### 2.6 AKT (transport)
- TES pages render the agreement text **in HTML** and link the full TES PDF, a TES summary, and **separate pay-table PDFs per date**: "Palkkataulukot 01.06.2026", "01.03.2025", and older back to 2020. Example page: https://akt.fi/palkat-ja-tyoehdot/tyoehtosopimukset/terminaalitoiminta [VERIFIED]
- No terms or copyright notice.
- Files sit under `akt.fi/wp-content/uploads/` and `akt.fi/site/assets/files/` [VERIFIED-SEARCH], for example https://akt.fi/site/assets/files/2234/kuorma-autoala_kotimaa_ruotsi_2025-2026.pdf

### 2.7 Rakennusliitto and Rakennusteollisuus RT (construction)
- **Rakennusliitto** publishes PDFs under `/media/`, for example https://rakennusliitto.fi/media/infraalantes_2025-2028_nettipdf.pdf and https://rakennusliitto.fi/media/maalausalantes_2025_2028.pdf [VERIFIED-SEARCH]
- **RT.** Public page with summaries and pay-increase schedules: https://rt.fi/en/tietoa-alasta/tyoelama/rakennusalan-tyoehtosopimukset/ [VERIFIED]
  - The full TES texts and the "Wages in the construction industry" pay page sit under the **members** section.
- The construction TES itself is on Finlex: https://finlex.fi/api/media/collective-agreement-general-applicability-decision/725189/collectiveAgreement/Rakennus2503.pdf [VERIFIED-SEARCH]

### 2.8 Pro, YTN, Palta, HALI, MaRa and Kiinteistötyönantajat
- **Pro.** One page per TES, for example https://proliitto.fi/palta-tes and https://proliitto.fi/teknologiateollisuus-tes. It also publishes plain-language TES PDFs, for example https://proliitto.fi/sites/default/files/2025-09/tes_selkokielella_rakennusala2025.pdf [VERIFIED-SEARCH]
- **YTN** (senior salaried employees). Their agreements, for example Tekylth2504, are on Finlex: https://finlex.fi/api/media/collective-agreement-general-applicability-decision/669704/collectiveAgreement/Tekylth2504.pdf [VERIFIED-SEARCH] YTN's own site was not checked. [UNVERIFIED]
- **Palta, HALI, MaRa and Kiinteistötyönantajat** (employer federations). Their own sites were **not checked directly**. [UNVERIFIED]
  - Their agreements are available via Finlex, for example Vartiointiala (security services, a Palta agreement): https://finlex.fi/api/media/collective-agreement-general-applicability-decision/551813/collectiveAgreement/Vartiointiala2304.pdf [VERIFIED-SEARCH]
  - Kiinteistöpalveluala (property services): https://www.finlex.fi/api/media/collective-agreement-general-applicability-decision/1154457/collectiveAgreement/Kiinteist%C3%B6palveluala2504.pdf [VERIFIED-SEARCH]
  - Matkailutyont2504 (hotel and restaurant workers): https://www.finlex.fi/api/media/collective-agreement-general-applicability-decision/682851/collectiveAgreement/Matkailutyont2504.pdf [VERIFIED-SEARCH]
  - HALI hosts an older TES PDF at https://www.hyvinvointiala.fi/wp-content/uploads/2020/09/yksityinensosiaalipalveluala_web.pdf [VERIFIED-SEARCH]
  - Erto hosts a HALI signing protocol: https://www.erto.fi/hubfs/Erto/d_Ty%C3%B6ehtosopimukset%20ja%20palkkasuositukset/Ty%C3%B6ehtosopimukset/Yksityinen%20sosiaalipalveluala/Yksityisen_sosiaalipalvelualan_tyoehtosopimuksen_allekirjoituspoytakirja%20_27.2.2026.pdf [VERIFIED-SEARCH]

---

## 3. Copyright status of TES texts

- **Copyright act 404/1961, 9 §** (as amended by 821/2005) [VERIFIED] https://www.wipo.int/wipolex/en/text/492737
  - Copyright does not exist in: (1) laws and decrees; (2) decisions, regulations and other documents published under the acts on the Statute Book (188/2000) and on authorities' regulation collections (189/2000); (3) treaties; (4) "viranomaisen tai muun julkisen toimielimen päätöksiin ja lausumiin" (decisions and statements of an authority or other public body); (5) official translations of these.
  - Subsection 2: independent works contained in such documents keep their protection.
- **How this applies to TES (our analysis).** [UNVERIFIED]
  - A TES is an agreement between private associations, so it is not a law, an authority decision, or a document published in the Statute Book.
  - The board's **general-applicability decision** is an authority decision and very likely falls under 9 § point 4. The decision text in the Finlex XML `<mainBody>` is therefore probably copyright-free.
  - The **agreement text attached to it** is an "independent work contained in" the document (9 § subsection 2), or simply not covered by 9 §. Unless it falls below the threshold of originality, it is probably protected.
  - Neither the Copyright Council (Tekijänoikeusneuvosto), Finlex, nor a union statement addressing TES copyright was found. The Copyright Council's statement 2020:4 applies 9 § to matriculation exam questions and illustrates the "authority" test: https://www.edilex.fi/tekijanoikeusneuvosto/fi/20200004.pdf [VERIFIED]
- **Duty to publish is not a license.** 56/2001 § 14 (as amended by 949/2011) requires free public online publication of generally binding agreements, which guarantees access. It does not grant reuse rights. [VERIFIED text; the interpretation is UNVERIFIED]
- **Pay tables.** Individual euro amounts are facts and unlikely to be protected as works. A complete table set could have **catalogue and database protection under 49 §**: 15 years, for compilations of a large amount of information or substantial investment. A contract term barring use of an insignificant part of a published database is void. [VERIFIED summary] https://www.minilex.fi/a/luettelon-ja-tietokannan-valmistajan-suoja
- **What publishers state.**
  - Finlex states no license; its footer disclaims content it did not produce itself.
  - Union PDFs carry no copyright line. PAM's site footer says "© PAM 2026".
  - No source found any explicit permission to reuse. [VERIFIED for the pages checked]
- **Recommendation.** Store structured facts (rates, supplement amounts, dates, rule parameters) with citations: source URL, page, and retrieval date. Link to the PDFs instead of rehosting them. Quote clauses only briefly. Get a short legal opinion or ask the parties (for example PAM and Kaupan liitto) for permission before a public launch.

---

## 4. Other aggregators and datasets

| Source | What it is | Notes |
|---|---|---|
| **tespalkka.fi** | Third-party site with TES pay tables **as HTML tables** plus a calculator. Example: https://tespalkka.fi/tes/vartiointiala/ | [VERIFIED] Cites the Finlex PDF page by page ("checked against the Finlex PDF on 24.11.2026"). Covers Helsinki-region and rest-of-Finland grids. Footer "© 2026 TES-palkka". No terms on the page. A close competitor or reference to compare against. |
| **tyohakuapu.fi** | TES pages, for example https://www.tyohakuapu.fi/tes/yksityisen-sosiaalipalvelualan-tyoehtosopimus | [VERIFIED-SEARCH] |
| **WageIndicator.org (fi-fi)** | Full TES texts in HTML, for example https://wageindicator.org/fi-fi/ai/tyoskentele-suomessa/tyoehtosopimus/tes-yksityinensosiaalipalveluala-2026-2028/ | [VERIFIED] `noindex, follow` robots meta tag. No license on the page. Not a primary source. |
| **expert-zoom.com, lawinsider.com** | Secondary copies and articles | [VERIFIED-SEARCH] Low trust. Avoid. |
| **Työsuojelu.fi** (labour inspectorate) | Explains general applicability ("about 160" generally binding TES). Does not host agreements. | [VERIFIED] https://tyosuojelu.fi/en/employment-relationship/collective-agreement |
| **Tilastokeskus** (Statistics Finland) | Open data under **CC BY 4.0** through the PxWeb API (JSON, CSV and other formats). Earnings statistics such as the earnings index (ansiotasoindeksi) and the structure of earnings statistics (palkkarakenne) are useful for sanity checks, but contain **no TES pay tables**. | [VERIFIED license] https://stat.fi/en/services/statistical-data-services/open-data-and-interfaces. Documentation of the earnings statistics: https://stat.fi/fi/dokumentaatio/tilastojen-dokumentaatio/pra [VERIFIED-SEARCH] |
| **Palkka.fi / Verohallinto** (Tax Administration) | Payroll service for household employers. No evidence of TES pay tables in it was found. | [UNVERIFIED] |
| **TE-palvelut / Työmarkkinatori** (public employment services) | Not checked | [UNVERIFIED] |
| **Netvisor / Visma blogs** | Not checked | [UNVERIFIED] |
| **GitHub: NVLev/LabourLens** | https://github.com/NVLev/LabourLens. Parses Finlex Akoma Ntoso and union TES PDF/HTML (pam.fi, kt.fi and others) for Russian-speaking workers, using FastAPI and Postgres. Rates are extracted with regex; pay-table extraction with `pdfplumber` is planned. **No license.** README status dated 5.8.2026. | [VERIFIED] It confirms the main difficulty: pay tables are not standardised across unions. |
| **GitHub: mundohire/eor-open-data** | Statutory minimum wages for 33 countries, CC BY 4.0. Not TES data. Finland has no statutory minimum wage. | [VERIFIED-SEARCH] |

No open, machine-readable dataset of Finnish TES pay tables was found. [VERIFIED in the searches made; not exhaustive]

---

## 5. Update cadence and pay rounds

- **2025 round.** Most private-sector agreements were renewed in February–May 2025 for terms of 2–3 years. [VERIFIED examples]
  - Commerce: 1.2.2025–31.1.2028, with increases of 2.9% (1.5.2025), 2.5% (1.8.2026) and 2.4% (1.5.2027). https://pam.fi/wp-content/uploads/2025/03/Kaupan-palkankorotusohje-vuosille-2025-2028.pdf
  - Hotel and restaurant (MaRaVa) pay tables are dated 1.9.2025, 1.6.2026 and 1.7.2027. https://www.pam.fi/en/tes/collective-agreement-hotel-restaurant-leisure/
  - Technology industry: ends 30.11.2027. Early termination was not used (decided June 2026).
  - AKT: agreements signed in 2025 had an option to end after two years. On 9.10.2026 the AKT board decided not to use it. The agreements now run to late January 2028 (truck driving) and late February 2028 (stevedoring), with 7.8% in total increases. "Negotiations for the next round begin in late 2027." https://www.sttinfo.fi/tiedote/72400198/aktn-alojen-tyoehtosopimuksiin-jatkovuosi?lang=fi
  - Private social services: 1.1.2026–30.4.2028, with pay-table steps on 1.8.2025, 1.9.2026 and 1.9.2027 (Finlex PDF table of contents).
  - Public sector: KVTES, SOTE-sopimus and HYVTES run 2025–2028 (kt.fi file names).
- **Typical pattern.** One general increase a year, usually in spring to autumn (May, June, July, August or September). Each step produces a new pay-table PDF on union sites, usually published one or more months before it takes effect: for example, PAM's March 2025 guide already contained the May 2027 tables. Working-time supplements (evening, night, Sunday) often stay flat or change separately. [VERIFIED for the PAM examples; the generalisation is UNVERIFIED]
- **Option-year checkpoints** in 2026 (technology industry in June, AKT in October) matter: an early termination would have triggered new pay tables in 2027. [VERIFIED]
- **Next round.** Late 2027 to early 2028, led by the export industries (the technology industry ends 30.11.2027). New tables will appear on union sites in roughly December 2027 to spring 2028, and on Finlex months later. [VERIFIED dates; the timeline estimate is UNVERIFIED]

---

## 6. Source table

| # | Name | URL | What's there | Format | License / terms | robots.txt | Update cadence |
|---|---|---|---|---|---|---|---|
| 1 | Finlex open data API | https://opendata.finlex.fi/finlex/avoindata/v1 (spec: /v3/api-docs) | Generally binding TES as `doc/collective-agreement-general-applicability-decision`, Finnish and Swedish | Akoma Ntoso XML (metadata and decision), JSON listings, TES as PDF attachments | **None stated** [VERIFIED absence]. No registration; User-Agent required; may return 429 | Not checked for the opendata host | API "with a small delay"; 10-minute cache note [VERIFIED] |
| 2 | Finlex web UI, TES | https://www.finlex.fi/fi/viranomaiset/tyoehtosopimukset | Same content; renders client-side | HTML (JS) and PDF | Footer disclaimer only | `Disallow: /_next/image` only [VERIFIED] | Index updated 2.12.2026; decisions several times a year |
| 3 | Finlex packages | https://www.finlex.fi/fi/avoin-data/lataa-aineistoja | Bulk download | ZIP of XML/PDF | None stated | n/a | Daily [VERIFIED] |
| 4 | PAM | https://www.pam.fi/ | TES PDFs, separate pay-table PDFs, Taskutes leaflets (fi/en/ru/ee) | PDF | "© PAM 2026" footer; no reuse terms | Allow all [VERIFIED] | New tables per increase step |
| 5 | Kaupan liitto | https://kauppa.fi/lataa/{id} | Joint guidelines with PAM | PDF | None seen | Blocks `/wp-admin/` only [VERIFIED] | Ad hoc |
| 6 | Tehy | https://www.tehy.fi/ | Pay summaries (private sector) | PDF | None seen | Drupal default (admin and search blocked) [VERIFIED] | Ad hoc |
| 7 | SuPer | https://www.superliitto.fi/ | TPTES PDF, pay-table PDF | HTML and PDF | None seen | Not checked | Per round |
| 8 | JHL | https://www.jhl.fi/app/uploads/ | Printable TES PDFs (for example the private social services TES, April 2026) | PDF | None seen | Not checked | Weeks after signing |
| 9 | KT | https://www.kt.fi/sites/default/files/media/document/ | KVTES, HYVTES, SOTE-sopimus documents | PDF | Not checked | Not checked | 2025–2028 term |
| 10 | Teollisuusliitto | https://www.teollisuusliitto.fi/wp-content/uploads/ | Technology industry TES and others | PDF | Not checked | Not checked | Per round |
| 11 | Teknologiateollisuus | teknologiateollisuus.fi/jasenille/... | TES PDFs in a members path | PDF | Members area: avoid | Not checked | Per round |
| 12 | AKT | https://akt.fi/palkat-ja-tyoehdot/tyoehtosopimukset/... | TES in HTML and PDF, pay-table PDFs per date | HTML and PDF | None seen | Not checked | Per increase step |
| 13 | Rakennusliitto / RT | https://rakennusliitto.fi/media/ ; https://rt.fi/... | TES PDFs (union); summaries (RT, full text for members) | PDF and HTML | RT site terms not read | Not checked | Per round |
| 14 | Pro | https://proliitto.fi/{sector}-tes | TES pages, plain-language PDFs | HTML and PDF | Not checked | Not checked | Per round |
| 15 | tespalkka.fi | https://tespalkka.fi/tes/... | Third-party HTML pay tables and calculator | HTML | "© 2026 TES-palkka" | Not checked | Checked against Finlex (24.11.2026) |
| 16 | WageIndicator | https://wageindicator.org/fi-fi/ai/... | TES texts | HTML | None on page; `noindex` | n/a | Unknown |
| 17 | Tilastokeskus | https://stat.fi/en/services/statistical-data-services/open-data-and-interfaces | Earnings statistics (no TES tables) | PxWeb JSON, CSV and other formats | **CC BY 4.0** [VERIFIED] | n/a | Quarterly or annual |
| 18 | LabourLens (GitHub) | https://github.com/NVLev/LabourLens | Parser for Finlex and union TES | Python code | No license | n/a | Status 5.8.2026 |

---

## 7. Suggested ingestion pipeline (design notes, not verified facts)

1. **Discover.** Page through `/akn/fi/doc/collective-agreement-general-applicability-decision/list?format=json&limit=…&lastSeen=…`. Send a descriptive User-Agent and gzip, and back off on 429.
2. **Parse each record.** For each `fin@` record, parse the XML: `docTitle`, parties, `dateSigned`, `<finlex:collectiveAgreements>` entries (start and end dates, PDF reference), and `isUniversallyApplicable`.
3. **Fetch PDFs.** Get new or changed PDFs through `.../collectiveAgreement/{file}.pdf` and store their SHA-256 hashes for change detection.
4. **Extract tables.** Find pay-table pages by their headings ("Palkkataulukko", "Palkkaliite", "taulukkopalkat"). Extract tables with pdfplumber or camelot. **Have a person review the result** and output versioned JSON (sector, pay group, region, experience step, monthly and hourly rate, effective date, source URL and page).
5. **Watch union pages for early updates** (Finlex lags by months): PAM `wp-content/uploads`, AKT pay-table lists, JHL, SuPer, KT. Mark data that comes only from a union source as "provisional until it appears in Finlex".
6. **Public-sector agreements** (KT) need their own adapter.
7. **Respect robots.txt.** Rate-limit requests. Do not crawl members areas. Do not redistribute the PDFs.

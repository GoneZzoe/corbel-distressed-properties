# Canadian municipal tax sale data source research

Reviewed December 8, 2026, Eastern time. The review used public notices, a count of field labels in one Gazette HTML page, robots files, and publisher policies. No record-level dataset or copy of a notice was retained. Counts describe advertised entries, not unique parcels, verified current listings, or records cleared for ingestion.

**Decision:** The Ontario Gazette HTML is the preferred pilot candidate. Ottawa is the conditional fallback. No source has verified permission for both automated retrieval and the proposed reuse in a realtor dashboard. Automated collection remains on hold.

## 1. Candidate comparison

| Criterion | [Ontario Gazette][gazette-46] | [City of Ottawa][ottawa-notice] | [Cape Breton Regional Municipality][cbrm-tax] |
| --- | --- | --- | --- |
| Coverage and format | Ontario municipal notices across multiple issuers. HTML by issue and section, with an official issue PDF. | Ottawa, Ontario. Municipal tender notice in HTML. | Cape Breton Regional Municipality, Nova Scotia. HTML index and announcements, with event-specific PDF tables. |
| Access without authentication | Issue 46 HTML returned HTTP 200 without a login. | Public official notice visible in indexed results, with no login shown. A direct unauthenticated request returned HTTP 403. | Municipal index returned HTTP 200 without a login. The linked notice PDF is publicly indexed. |
| Source identifiers | Issue and municipal notice references, with roll numbers, PINs, and sometimes municipal file numbers. One tender item may include multiple PINs. | Numbered tender items, PINs and roll numbers. The URL can be reused for later events. | Tax sale reference per row and additional numeric columns. Their meanings are not consistently labelled in the sample. |
| Civic address, locality and province | Civic address where assigned. Some entries give only a locality or legal description. Use the issuer for municipality and retain a published locality separately. Province is Ontario. | Street-style locations and municipality are published. Validate zero-number and vacant-land entries before treating them as civic addresses. Province is Ontario. | Property description and community columns. Some rows have no civic number or contain more than one location. Province is Nova Scotia. |
| Minimum bid or listing price | Explicit minimum tender in CAD. | Explicit minimum tender in CAD. The notice describes it as the cancellation price on the first day of advertising. | The index describes a minimum bid plus an administration fee. The December PDF labels its numeric column as amount. Confirm that column's meaning before mapping it. |
| Explicit unpaid tax balance | No separate arrears amount observed in the sample. | No separate arrears amount observed in the sample. | No separate arrears amount identified in the sample. |
| Notice date and deadline | Issue 46 is dated November 14, with web publication metadata November 13. Sample tenders close December 9 and 10 at 3 p.m. local time. | The municipal page's precise publication date was not independently confirmed. The corresponding Gazette issue is dated November 21. Tender closes December 17 at 3 p.m. local time. | Municipal announcement published November 6. December 8 auction bidding was scheduled for 11 a.m. local time. This is an auction start, with no tender cutoff inferred. |
| Active vs historical | Archive includes past issues. The Issue 46 samples were before their advertised deadlines at review time. The issuing municipality must confirm continued availability and withdrawals. | The December notice was before its advertised deadline. Property-level availability is unconfirmed. A September Ottawa notice survives in the Gazette as an expired example. | The advertised December 8 start time had passed by the time of review. Historical results are linked separately. No later active batch was confirmed. |
| Potential volume and 20-record threshold | 21 labelled minimum-tender entries in Issue 46, across the Norfolk and Addington Highlands sections. This meets 20 source-verifiable advertised entries at notice level. At least one explicitly lacks a municipal address. Twenty eligible, current, or address-complete records were not established. | Five advertised entries in the reviewed notice, independently matched at batch level to the Gazette. Twenty distinct municipal-site entries were not established. | At least 20 advertised rows are visible in the December PDF. Exact total and 20 eligible records were not established. The reviewed batch contributes zero active candidates at review time. |
| Update frequency | Recent issue dates follow a weekly cadence. Tax-sale content depends on municipal submissions. | Event-driven. September and December examples show repeat publication, with no fixed cadence verified. | Event-driven. March and July results and the December event show multiple batches in 2026. |
| Parsing and maintenance estimate | Medium to high. HTML is text-based, but municipality sections, prose, abbreviations, and grouped parcels vary. An additional municipal status review is necessary. | Low to medium for the reviewed HTML structure, with higher operational burden because the page changes by event and direct access is blocked from the review environment. | High. PDF row layout, field-label ambiguity, changing attachments, and owner data require a publisher-provided redacted export. |
| Licensing and automation | Unverified. HTML path is outside the reviewed robots exclusions. Gazette PDFs matching the listed pattern are excluded. No notice-specific reuse grant verified. | Unverified. The website terms assert copyright. No open-data grant for the notice was verified. Stop on the observed 403. | Unverified. Public notice paths are outside the reviewed robots exclusion. No reuse grant or explicit automation approval verified. |
| Privacy risks | Contact information appears in the notice, and parcel data can be linked to owner data elsewhere. | Contact information, civic addresses, and property identifiers require a narrow approved field list and restricted display. | High. The PDF explicitly includes an owner or taxpayer column adjacent to location and amount. Do not use that PDF as an automated ingestion source. |

The volume check establishes source availability only. It does not establish licence scope, a minimum number of active records on any future date, or eligibility for display. The Ottawa HTML and Gazette copies of the same tender count as one event. [Gazette Issue 46][gazette-46] · [Gazette Issue 47][gazette-47] · [September Ottawa notice][gazette-35] · [CBRM December announcement][cbrm-date] · [CBRM notice PDF][cbrm-pdf]

## 2. Compliance evidence and references

- **Ontario Gazette.** The [www robots file][on-robots] returned HTTP 200. Its wildcard group specifies a one-second crawl delay and excludes `/files/20*-*/ontariogazette*.pdf$`. The [bare-domain robots URL][on-robots-bare] redirected to the same file. The [Issue 46 landing page][gazette-issue] links to a PDF with the matching filename pattern. The reviewed section HTML has no matching exclusion. Ontario's terms point to its copyright policy. The policy allows unchanged non-commercial reproduction with credit and Crown acknowledgment. Commercial reproduction generally requires a licence, subject to listed exceptions. The legal-material exception names statutes, regulations, and judicial decisions. No evidence established that municipal notices fall within it. The open licence applies to clearly marked material and excludes personal information and certain third-party rights. No applicable label was found on the reviewed notice. Request written confirmation covering the specific paths, municipal third-party rights, field extraction, retention, and dashboard reuse. [Terms][on-terms] · [Copyright][on-copyright] · [Open Government Licence][on-ogl] · [Gazette index and official PDF guidance][gazette-index]
- **Ottawa.** The [robots file][ottawa-robots] returned HTTP 200. No wildcard rule excluded the reviewed tender URL. The official indexed copy shows the notice, but the direct request returned 403. The cause was not established. Do not retry through mirrors, alternate identities, or browser automation to obtain an automated feed. The City's website terms assert copyright. Its separate open-data licence applies to information offered under that licence, and no such designation was verified for this notice. Ask for an authorized endpoint or redacted export and written confirmation of reuse scope. [Website terms][ottawa-terms] · [Open Data licence][ottawa-ogl] · [Official notice][ottawa-notice]
- **CBRM.** The [robots file][cbrm-robots] returned HTTP 200. Its wildcard group excludes `/wp-admin/`, with an exception for `admin-ajax.php`. It does not exclude the reviewed tax-sale page or attachment path. The index provides sale disclaimers and bidding terms, which do not grant data reuse. A limited review of the notice, index, and site search did not locate an applicable website or notice licence or explicit permission for automation and republication. Request a publisher-provided owner-free feed with permission and field definitions before reconsidering the source. [Municipal tax sales page][cbrm-tax] · [December announcement][cbrm-date] · [PDF column evidence][cbrm-pdf]
- **Open data screening.** A targeted search of the Ontario and Ottawa catalogues did not identify a matching tax-sale notice dataset with an explicit reuse licence. That search does not rule out datasets unavailable through the public catalogue. The [Ontario catalogue robots file][on-data-robots] excludes `/api/`. [Open Ottawa's robots file][ottawa-data-robots] lists a 60-second crawl delay, and the portal publishes a catalogue Search API guide. No API was used to retrieve listings. A programme-wide licence or catalogue API is insufficient to establish permission for a specific notice or dataset. [Ontario Data Catalogue][on-data] · [Open Ottawa][ottawa-data] · [Open Ottawa Search API guide][ottawa-api]

Robots directives address crawler access. They do not grant copyright permission or authorize the intended reuse. Public visibility and a successful request are insufficient evidence of permission. The assessment covers the exact hosts and paths reviewed. Recheck both if a future approved URL redirects.

## 3. Proposed field mappings

These are proposed ingestion fields for review. This is not a database design.

| Field | Mapping and validation |
| --- | --- |
| `source`, `source_url`, `notice_ref` | Publisher key, canonical public notice URL, and issue plus municipal notice reference for the Gazette. For a reusable municipal URL, include the event reference or scheduled date in the notice identity. |
| `source_item_ref` | Prefer a documented municipal file or item reference scoped to the notice and municipality. If necessary, assess an approved roll or PIN-based key internally. Keep identifiers as strings. Do not split a bundled tender into multiple independently priced entries. Review ambiguous identities and reconcile overlaps across publishers. |
| `municipality`, `locality`, `province`, `civic_address` | Use the stated municipality and preserve separately stated locality. Map the declared province to `ON` or `NS`. Use null when no unambiguous civic address is supplied. Never substitute an auction venue or tender office address. |
| `minimum_tender_cents`, `minimum_auction_bid_cents`, `currency` | Convert only the corresponding explicit and documented amount into integer CAD cents. Leave the other minimum null. Keep fees separate. Hold CBRM amount fields until confirmed by the publisher. |
| `tax_arrears_cents`, `assessed_value_cents`, `assessment_year`, `final_sale_price_cents` | Use distinct nullable fields from explicit values with the correct label. Record an assessment year only when stated. A high bid or an award notice alone does not establish a completed sale price. |
| `issue_date`, `published_on`, `tender_deadline_at`, `auction_starts_at` | Store issue and web publication dates separately when stated. Record explicit local times with their confirmed time zone and convert to an instant. Preserve the distinction between closing and opening. Do not manufacture a cutoff from a date-only notice. |
| `source_status`, `status_checked_at`, `approval_status`, `distressed_score` | Track notice status and confirmation time separately from human approval. Use pending review for fresh items. Expired, withdrawn, or unverified entries are ineligible for display. Keep `distressed_score` null during the first phase. |

**Synthetic example:** In a fictional tender, `source_item_ref = "DEMO-LOT-A"`, `minimum_tender_cents = 1250000`, `assessed_value_cents = 4500000`, and both `tax_arrears_cents` and `final_sale_price_cents` are null. The two stated amounts are independent.

## 4. Data quality limitations

- The minimum tender is a bid floor. Under Ontario's Municipal Act, a cancellation price can include arrears, current taxes, interest, penalties, and reasonable costs. The published minimum may be a snapshot from initial advertising. Standalone unpaid taxes, assessed value, winning bid, and completed sale price are different quantities. Never infer one from another. A tax-sale minimum is also distinct from a conventional listing price. [Municipal Act, Part XI][municipal-act] · [Municipal Tax Sales Rules][tax-rules] · [Ottawa tender guidance][ottawa-guide]
- A passed deadline means the notice is historical, even when the publisher leaves it under an upcoming heading. A future deadline establishes advertised timing only. Withdrawal, postponement, redemption, or cancellation can make the original notice stale. Use a permitted municipal status check before display. Norfolk expressly says it updates listings when properties become unavailable. [Norfolk tax sale page][norfolk-tax] · [CBRM tax sale results terminology][cbrm-tax]
- HTML and official Gazette PDFs may differ. Keep provenance and hold discrepancies for review, without automatically retrieving excluded PDFs. The same land may be re-advertised, appear in two sources, or be offered with other parcels in one tender. Keep notice-event identity distinct from parcel identity. [Gazette archive guidance][gazette-index]
- A missing or ambiguous civic address is a data limitation. A parcel identifier or address can become identifying when combined with other data. Avoid owner lookup, enrichment, contact details, personal information, legal-description free text, and raw notice retention. Confirm the allowed use of civic addresses and non-personal identifiers before collection.

## 5. Recommended primary source

**Ontario Gazette tax-sale HTML, conditional on written permission.** It offers the best Ontario coverage and a verifiable sample above the 20-entry threshold. Request confirmation for a bounded pilot across designated HTML issue sections and a permitted method to verify ongoing status with the issuing municipalities. Ask for a structured, explicitly licensed export if permission does not cover the HTML workflow. A positive answer should cover both automated access and the planned internal processing and display.

## 6. Recommended fallback source

**City of Ottawa public tenders, conditional on an authorized delivery method and written reuse permission.** The sample structure is relatively consistent and aligns with the Ontario focus. A small publisher-provided feed or export would be suitable for an overlap and validation pilot. The five-entry sample does not by itself satisfy a 20-entry requirement. Avoid the blocked direct endpoint unless the City provides an approved means of access. Keep CBRM on hold unless it can supply an owner-free feed and confirm access, licensing, and amount semantics.

## 7. Outstanding questions for the reviewer

1. Is the intended use limited to internal training, or should written permission cover an externally accessible or commercial realtor dashboard? Who will obtain and retain confirmation from the publisher and any relevant municipal rights holder?
2. Must the pilot have 20 currently active and display-eligible entries, or can historical, source-verifiable notices count toward validation? Are records without civic addresses eligible for internal review?
3. Which location and property identifiers can be retained internally or shown to realtors? What retention and deletion periods should apply to withdrawn, expired, or historical records?
4. Is municipal status confirmation required for each property immediately before approval, and how often should approved listings be rechecked?
5. If the publisher cannot authorize a page crawl, can the pilot use an explicitly licensed publisher export or remain on synthetic data while permissions are unresolved?

## 8. Proposed scraper strategy

1. Record the publisher's written grant or dataset-specific licence, approved paths and hosts, permitted fields, attribution, rate limits, retention, and display scope before enabling anything. Prefer a documented, licensed feed over HTML.
2. For approved Gazette HTML, use a small allowlist of issue-section URLs and an identified client. Recheck robots on the exact host, follow the stricter of publisher limits and robots directives, and start with at most one serial discovery check per day when permitted. Use conditional requests when available. Stop on access denial, anti-bot challenges, conflicting rules, or unexpected redirects. Pause and honour `Retry-After` on rate limiting. Never automate PDF fetches for excluded Gazette paths.
3. Validate only a field allowlist. Exclude contact blocks, owner information, raw excerpts, and free text from storage, logs, test fixtures, and reports. If source layout prevents isolating permitted fields or contains inseparable personal information, stop using that input and request a redacted feed. Use synthetic fixtures to test grouped parcels, missing addresses, ambiguous amounts, and expired or withdrawn notices.
4. Preserve source references, reconcile duplicate notice copies, and hold parse anomalies, changed amounts, and uncertain status for review. Require a current authorized status check and human approval before display. Suppress expired or withdrawn notices from the dashboard. Keep privileged credentials and all future database writes server-side. Derive no distress score.

[gazette-46]: https://www.ontario.ca/document/ontario-gazette-volume-159-issue-46-november-14-2026/sale-land-tax-arrears-public-tender
[gazette-issue]: https://www.ontario.ca/document/ontario-gazette-volume-159-issue-46-november-14-2026
[gazette-47]: https://www.ontario.ca/document/ontario-gazette-volume-159-issue-47-november-21-2026/sale-land-tax-arrears-public-tender
[gazette-35]: https://www.ontario.ca/document/ontario-gazette-volume-159-issue-35-august-29-2026/sale-land-tax-arrears-public-tender
[gazette-index]: https://www.ontario.ca/search/ontario-gazette
[on-robots]: https://www.ontario.ca/robots.txt
[on-robots-bare]: https://ontario.ca/robots.txt
[on-terms]: https://www.ontario.ca/page/terms-use
[on-copyright]: https://www.ontario.ca/page/copyright-information
[on-ogl]: https://www.ontario.ca/page/open-government-licence-ontario
[municipal-act]: https://www.ontario.ca/laws/statute/01m25
[tax-rules]: https://www.ontario.ca/laws/regulation/030181
[norfolk-tax]: https://www.norfolkcounty.ca/council-administration-and-government/property-taxes/tax-sale-for-unpaid-taxes/
[ottawa-notice]: https://ottawa.ca/en/living-ottawa/taxes/property-taxes/sale-properties-unpaid-taxes/sale-land-public-tender
[ottawa-guide]: https://ottawa.ca/en/living-ottawa/taxes/property-taxes/sale-properties-unpaid-taxes/what-you-should-know-submitting-tender
[ottawa-robots]: https://ottawa.ca/robots.txt
[ottawa-terms]: https://ottawa.ca/en/city-hall/accountability-and-transparency/disclaimer
[ottawa-ogl]: https://ottawa.ca/en/city-hall/open-transparent-and-accountable-government/open-data/open-data-licence-version-20
[cbrm-tax]: https://cbrm.ns.ca/business/property-sales-management/tax-sales/
[cbrm-date]: https://cbrm.ns.ca/tax-sales-december-8-2026/
[cbrm-pdf]: https://cbrm.ns.ca/wp-content/uploads/2026/11/Tax-Sale-December-8-2026.pdf
[cbrm-robots]: https://cbrm.ns.ca/robots.txt
[on-data]: https://data.ontario.ca/
[on-data-robots]: https://data.ontario.ca/robots.txt
[ottawa-data]: https://open.ottawa.ca/
[ottawa-data-robots]: https://open.ottawa.ca/robots.txt
[ottawa-api]: https://open.ottawa.ca/api/search/definition/

# Architecture decisions

## ADR-001 · Historical notices in the verification sample

- **Context:** Active listings fluctuate, while extraction accuracy requires 20 manually verified records.
- **Decision:** Historical notices may count when access and reuse are permitted.
- **Alternatives considered:** Require 20 active notices or count synthetic fixtures toward the manual verification.
- **Rationale:** Permitted archives provide stable evidence for extraction accuracy. Synthetic fixtures establish offline behavior only.
- **Consequences:** Record verification and display eligibility separately. The 20-record manual source verification remains outstanding.
- **Review status:** Adopted for Milestone 3A. Publisher permission and execution are pending.

## ADR-002 · Provisional bedroom value

- **Context:** The source may omit bedroom counts, and the future ingestion contract is still provisional.
- **Decision:** Map unavailable bedroom information to `"unknown"` in one constant in `scraper/map-payload.ts`.
- **Alternatives considered:** Omit the field, use null, or encode a numeric sentinel.
- **Rationale:** The string states that the count is unavailable without asserting a numerical property fact.
- **Consequences:** Confirm the permitted value and final type when the ingestion contract is reviewed.
- **Review status:** Adopted provisionally. Instructor review requested.

## ADR-003 · Civic address eligibility

- **Context:** Some notices identify land by legal description or an ambiguous set of addresses.
- **Decision:** Exclude candidates without one unambiguous civic address and retain aggregate rejection counts.
- **Alternatives considered:** Allow location-only rows or look up a replacement address.
- **Rationale:** Published locality and legal descriptions can be insufficient to identify a civic address.
- **Consequences:** The provisional fixture validator accepts a conservative street-address subset and preserves explicit unit designators and their leading zeros. Ambiguous address ranges remain excluded. Valid real-world variants may require authorized verification and a later parser revision.
- **Review status:** Adopted for Milestone 3A.

## ADR-004 · Minimum tender mapping

- **Context:** A notice may show several amounts with different meanings.
- **Decision:** Map an explicit positive minimum tender to `price` and describe it in `distressed_notes`. Keep independently published arrears, assessment, and final sale price separate.
- **Alternatives considered:** Use an assessment as fallback, infer arrears from the minimum tender, or wait for a dedicated API price-type field.
- **Rationale:** A price floor and debt balance answer different questions. The note preserves the semantics at the provisional API boundary.
- **Consequences:** Missing minimum tender excludes an item. Convert exact integer cents to numeric CAD only at mapping. Assessment and final sale price stay in the normalized model pending an agreed payload contract.
- **Review status:** Adopted for Milestone 3A. Final API contract and labels are pending.

## ADR-005 · Property and notice identity

- **Context:** A parcel can reappear in later events. One tender can also cover multiple parcels.
- **Decision:** Preserve parcel references separately from the municipality, notice reference, and item reference that identify a tender in the synthetic source. Keep one amount per bundle. Add no database tables at this milestone.
- **Alternatives considered:** Deduplicate every record by civic address or parcel only, or introduce a database relationship now.
- **Rationale:** Separate identities preserve relistings and prevent assigning one bundled price to each parcel.
- **Consequences:** Offline duplicate handling is limited to the same synthetic notice identity. Exact normalized repeats retain one candidate. Conflicting repeats with the same complete notice identity are all excluded. Rows without a complete notice identity are rejected individually before grouping. Parcel reference handling is defined in ADR-010. Distinct units with distinct tender references remain separate. Cross-publisher reconciliation and durable deduplication belong to later milestones.
- **Review status:** Adopted for Milestone 3A. Durable identifiers and conflict resolution remain open.

## ADR-006 · Extraction validity and listing eligibility

- **Context:** A notice can parse correctly even when withdrawn, expired, or awaiting verification.
- **Decision:** Apply source field validation and notice eligibility separately. Exclude at-deadline, past-deadline, withdrawn, and unverified records from the eligible offline payloads. Keep approval and visibility server-owned.
- **Alternatives considered:** Emit all parseable notices as listing candidates or classify future deadlines alone as active.
- **Rationale:** A future timestamp describes the advertised schedule. A date-only deadline is insufficient for eligibility and is never converted to a cutoff. Availability and approval require their own evidence.
- **Consequences:** An offline eligible count means the fixture passed extraction and local rules. Any future dashboard still needs authorized current status confirmation and manual approval.
- **Review status:** Adopted for Milestone 3A. Future status confirmation workflow remains open.

## ADR-007 · Conditional primary source and offline boundary

- **Context:** Ontario Gazette HTML is the preferred candidate, with live automation and reuse permission outstanding.
- **Decision:** Continue development against versioned synthetic HTML. Permit only local file input and fictional provenance URLs at this milestone.
- **Alternatives considered:** Start live collection now or wait to develop any parser.
- **Rationale:** Offline work can validate the pipeline and failure handling while the source is unapproved.
- **Consequences:** Fixture selectors are provisional. The Ottawa fallback also requires authorization. The pipeline has no live HTTP client or ingestion integration.
- **Review status:** Adopted for Milestone 3A. External authorization and live-source verification remain pending.

## ADR-008 · Explicit tax-sale evidence and missing distress information

- **Context:** The assignment supports a tax-sale signal. Municipal notices may not publish a standalone tax balance or evidence for other distress fields.
- **Decision:** Emit one `pre_foreclosure_signals` entry of type `tax_sale` only when the source explicitly classifies the notice as a tax sale. The provisional fixture represents that evidence with `data-sale-type="tax_sale"` on its notice section. Use that notice's validated `source_url`. Set `observed_at` to the UTC calendar date of the extraction run's clock, formatted as `YYYY-MM-DD`. Keep the source's publication date separately in `published_on`, even when it differs from the observation date.
- **Alternatives considered:** Omit all signals, assume a tax sale from the fixture format or minimum tender, or backdate the observation to the source publication date.
- **Rationale:** Explicit source classification supports the signal. The observation date records when the pipeline read the evidence, while publication records when the issuer published it. A tax-sale label does not establish a balance, utility interruption, vacancy, or score.
- **Consequences:** Omit the signal when explicit evidence is absent. Keep missing arrears and distress score null. Omit utility shutoff indicators and vacancy score. Use notes to describe explicit evidence, provenance, and the price type as defined in ADR-009. A rerun on a new UTC day can produce a new observation date. No owner information enters the payload.
- **Review status:** Adopted in the Milestone 3A review. Real-source evidence mapping remains pending authorized verification.

## ADR-009 · Explicit distress evidence and notice notes

- **Context:** A tender price or deadline can be present without evidence of financial distress.
- **Decision:** Require an explicitly labelled tax sale or an independently published positive delinquent tax balance. Record `missingDistressEvidence` as a rejection reason when neither is present. Generate notes using the qualifying evidence, issuing municipality, notice reference, publication date when available or a labelled UTC observation date otherwise, and the CAD minimum tender price semantics.
- **Alternatives considered:** Admit every valid tender, infer distress from the price or deadline, or require a tax-sale label even when positive arrears are explicitly published.
- **Rationale:** Both accepted signals have source evidence. A low price or future deadline provides no such evidence.
- **Consequences:** An arrears-only notice can qualify without a tax-sale signal or claim. Notes use validated provenance fields and fixed labels without copying notice prose or including personal information.
- **Review status:** Adopted for the offline pipeline. Evidence extraction for real sources remains subject to authorized verification.

## ADR-010 · Optional parcel references

- **Context:** A source may omit parcel references while still identifying a tender by municipality, notice reference, and item reference.
- **Decision:** Accept an empty parcel reference list when the required notice identifiers are valid. Validate the syntax and uniqueness of supplied references.
- **Alternatives considered:** Require a parcel reference for every notice or accept supplied references without validation.
- **Rationale:** Parcel identity and tender identity serve different purposes. A missing parcel reference does not erase the tender identity.
- **Consequences:** The provisional payload uses an empty `parcel_refs` array when absent. Missing required notice identifiers are still grounds for rejection. A repeated notice whose normalized records disagree is still a conflict.
- **Review status:** Adopted for the offline pipeline. Cross-source property reconciliation remains pending.

## ADR-011 · Database identity for properties

- **Context:** Two concurrent inserts must not create two properties for the same source identity or civic address. A single address can legitimately recur across municipalities or represent separate units.
- **Decision:** Store the provenance fields in `market_metrics`. A partial unique expression index uses its source and source ID when the ID is present. Store identifiers as JSON strings with exact case-sensitive comparison, preserving leading zeros. A separate unique expression index uses the canonical province, municipality, and unit-aware address. The row keeps the original display address.
- **Alternatives considered:** Application-only deduplication, writable identity columns copied from JSON, or a unique index on street address alone.
- **Rationale:** Database indexes arbitrate concurrent transactions. Expressions read the authoritative values and cannot drift from a writable duplicate.
- **Consequences:** PostgreSQL applies both identities and the independent slug constraint, including on updates. The MVP uses ASCII case folding, trims and collapses ASCII whitespace, accepts Canadian province and territory codes or the listed full names, and recognizes explicit `Unit`, `Apt`, `Suite`, and suffix `#` forms. It preserves the full unit token and leading zeros. It does not expand street abbreviations, merge broader spelling or accent variants, or guess whether a hyphen means a unit or a civic range. Required address, city, and province let every stored property participate in the address index. A missing or JSON-null source ID has no entry in the source index. Cross-source history, normalization upgrades, and conflict-to-result mapping belong to later milestones.
- **Review status:** Implemented and verified with synthetic data on local PostgreSQL 18.7, including commit and rollback races. Awaiting review.

## ADR-012 · Single-record ingestion and business equivalence

- **Context:** A retried notice can carry equivalent content with a new observation date. Unrelated inputs can generate the same slug, and source and address identities can disagree.
- **Decision:** Run insert, conflict resolution, comparison, and updates on one checked-out PostgreSQL connection in a READ COMMITTED transaction. After a blocked insert returns no row, the next statement sees the committed winner. Resolve identity using the exact source pair and the migration's canonical address functions. Lock any matched rows in UUID order. If neither identity matches, retry with a suffixed slug. Return the outcome only after commit.
- **Business fields:** Compare price, beds, postal code, latitude, longitude, area, delinquent tax balance, vacancy score, distinct pre-foreclosure signal types, distinct utility shutoff indicator types, and substantive distress notes. Compare title and location when the source matches. Address, municipality, and province are identity fields and the stored display address is preserved. Cross-source comparison disregards display labels and strips the issuer, notice reference and date from the known generated note template. For the same source, only the template's labelled observation date is dropped. Free-form notes are compared in full. Observation dates, signal URLs, market provenance, slug, generated values, and server-owned fields are outside the business comparison.
- **Alternatives considered:** Overwrite by address, compare entire rows, or use one conflict target without checking the other identity.
- **Rationale:** Identity checks prevent changing the wrong property or silently replacing a notice. Comparing only business content prevents unnecessary reapproval. Database numeric comparison avoids converting stored decimal values to JavaScript numbers.
- **Consequences:** Reject split identities, unconfirmed notice replacement, and a known notice at a changed canonical address. The same source may update by canonical address when both IDs are absent. Cross-source address matches are read-only and skip only for equivalent business facts. A same-source business change returns the property to pending. A skip preserves the row and its previous observation and approval state. The first source remains authoritative for stored provenance. Approval, visibility, and scoring remain server-owned.
- **Review status:** Verified with synthetic records on local PostgreSQL 18.7 and reused by the batch API.

## ADR-013 · Tender deadline persistence

- **Context:** The offline scraper emits an offset-qualified tender deadline, and existing properties may have no known deadline.
- **Decision:** Store the deadline in a nullable PostgreSQL `timestamptz` column and compare supplied deadlines as instants in the ingestion transaction. Omission and explicit null both mean the incoming record has no new deadline information.
- **Alternatives considered:** Compare the source strings or clear the stored value when a deadline is absent.
- **Rationale:** Equivalent offsets must preserve approval. A missing value provides no evidence that the source withdrew the deadline.
- **Consequences:** Existing rows start with NULL. A changed deadline on a matched notice requires reapproval. An update to another field preserves an already known deadline when the input omits it.
- **Review status:** Implemented with PostgreSQL integration coverage.

## ADR-014 · Ordered batch ingestion and request audit

- **Context:** Scrapers need a source-bound HTTP endpoint that reports outcomes for valid and invalid rows in input order and supports a preview against database state.
- **Decision:** Use one shared Zod contract with a strict envelope and 1–100 opaque items. Validate each item independently. Unknown fields reject the item. A missing or invalid source ID is returned as JSON null. The scraper maps its municipality, notice reference, and item reference to the stable source ID already used for offline grouping.
- **Authentication:** A scraper presents a base64url-encoded 256-bit bearer secret. PostgreSQL stores its SHA-256 digest, source, key ID, and revocation time. Check revocation at request authentication. Record the registered source and known key ID on audit rows, leaving them null when no key is recognized. For an authentication failure, the body is unread and the dry-run flag is null.
- **Transaction and audit:** Run each classified item using the same transaction connection in input order. Commit real property changes and the success audit together. Dry-run does not persist properties but retains a request audit. Run the same writes and classification, roll back the property transaction, then write the predicted audit separately. A database failure returns a generic server error without provisional item outcomes. Record a zero-count failure audit when the database is available. No body or bearer secret is stored in audit.
- **Alternatives considered:** Commit each item independently, simulate dry-run with a separate read-only classifier, or omit its audit.
- **Rationale:** A shared execution path gives later items visibility into earlier items and keeps classification consistent. The real request transaction ties reported success to durable property changes and audit. A separate dry-run audit records the prediction after rollback.
- **Consequences:** Validation and business rejections can coexist with successful items. Unexpected database errors abort the batch. A dry-run predicts outcomes for the database state it observed. Concurrent writes can change a later real request's outcomes.
- **Review status:** Verified over local HTTP with synthetic scraper output and PostgreSQL 18.7. Awaiting review.

## ADR-015 · Versioned review and current realtor visibility

- **Context:** An operator can inspect a pending record while ingestion updates it. Tender notices can expire after approval or have no known cutoff. No individual identity system exists in the project.
- **Decision:** Assign an opaque UUID review version on creation and replace it in the same write as an ingestion business change. Approval is one conditional update requiring the reviewed UUID, property ID, and pending status. Identical replays and the approval operation preserve the version.
- **Access:** For local synthetic demos, validate HTTP Basic credentials against two fixed server-configured roles. Authorize the realtor role in the data access layer before opening a database connection. The review CLI uses local database authorization and remains separate from dashboard authentication.
- **Visibility:** Query approved, active, private realtor-only rows at request time, using a strict future comparison against the database statement clock. Hide rows at their exact cutoff. Retain rows with no deadline for follow-up and hide them because no other current-eligibility evidence is modeled. Disable shared and browser response caching for this route.
- **Alternatives considered:** Approve by ID alone, use a timestamp as the review token, show undated rows while approved, or cache the list for a fixed interval.
- **Rationale:** A version binds the approval to the reviewed content. A fresh, deadline-aware query avoids serving stale eligibility. Separate tender and arrears labels preserve the meaning of the source values.
- **Consequences:** Re-review changes before approval. The local credentials are suitable for loopback synthetic demos. Hosted access requires verified individual identities, transport security, and role provisioning. Live notices still require source authorization and verification.
- **Review status:** Verified with synthetic data and local PostgreSQL. Awaiting review.

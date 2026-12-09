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
- **Consequences:** Offline duplicate handling is limited to the same synthetic notice identity. Exact normalized repeats retain one candidate. Conflicting repeats with the same complete notice identity are all excluded. Rows with missing or invalid identifiers are rejected individually before grouping. Distinct units with distinct tender references remain separate. Cross-publisher reconciliation and durable deduplication belong to later milestones.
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
- **Consequences:** Omit the signal when explicit evidence is absent. Keep missing arrears and distress score null. Omit utility shutoff indicators and vacancy score. Use notes only to explain the price type. A rerun on a new UTC day can produce a new observation date. No owner information enters the payload.
- **Review status:** Adopted in the Milestone 3A review. Real-source evidence mapping remains pending authorized verification.

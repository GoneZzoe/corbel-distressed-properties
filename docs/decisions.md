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
- **Consequences:** The provisional fixture validator accepts a conservative street-address subset. Valid real-world variants may require authorized verification and a later parser revision.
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
- **Consequences:** Offline duplicate handling is limited to the same synthetic notice identity. Exact normalized repeats retain one candidate. Conflicting repeats are all excluded. Cross-publisher reconciliation and durable deduplication belong to later milestones.
- **Review status:** Adopted for Milestone 3A. Durable identifiers and conflict resolution remain open.

## ADR-006 · Extraction validity and listing eligibility

- **Context:** A notice can parse correctly even when withdrawn, expired, or awaiting verification.
- **Decision:** Apply source field validation and notice eligibility separately. Exclude past-deadline, withdrawn, and unverified records from the eligible offline payloads. Keep approval and visibility server-owned.
- **Alternatives considered:** Emit all parseable notices as listing candidates or classify future deadlines alone as active.
- **Rationale:** A future date describes the advertised schedule. Availability and approval require their own evidence.
- **Consequences:** An offline eligible count means the fixture passed extraction and local rules. Any future dashboard still needs authorized current status confirmation and manual approval.
- **Review status:** Adopted for Milestone 3A. Future status confirmation workflow remains open.

## ADR-007 · Conditional primary source and offline boundary

- **Context:** Ontario Gazette HTML is the preferred candidate, with live automation and reuse permission outstanding.
- **Decision:** Continue development against versioned synthetic HTML. Permit only local file input and fictional provenance URLs at this milestone.
- **Alternatives considered:** Start live collection now or wait to develop any parser.
- **Rationale:** Offline work can validate the pipeline and failure handling while the source is unapproved.
- **Consequences:** Fixture selectors are provisional. The Ottawa fallback also requires authorization. The pipeline has no live HTTP client or ingestion integration.
- **Review status:** Adopted for Milestone 3A. External authorization and live-source verification remain pending.

## ADR-008 · Missing distress information

- **Context:** Municipal notices do not necessarily publish a standalone tax balance or evidence for other distress fields.
- **Decision:** Leave missing distress data null or absent. Preserve explicitly published arrears only. Use notes to identify the price type and keep the distress score null.
- **Alternatives considered:** Substitute zeros or infer indicators from the tax sale or a vacant-land description.
- **Rationale:** An unknown value is distinct from a measured zero. Vacant land does not establish building vacancy.
- **Consequences:** The provisional payload omits pre-foreclosure signals, utility shutoff indicators, and vacancy score. It carries no property-owner information.
- **Review status:** Adopted for Milestone 3A.

# Project roadmap

| # | Milestone | Status |
| --- | --- | --- |
| 1 | Project initialization | Complete |
| 2 | Public data source research and compliance | Research complete, source permission pending |
| 3 | Scraper implementation | 3A offline pipeline complete; live integration pending |
| 4 | Database schema and migrations | 4A properties migration and local PostgreSQL verification complete |
| 5 | Ingestion API | Single-record persistence verified. HTTP and batch work pending |
| 6 | Authentication, deduplication and auditing | Pending |
| 7 | Approval workflow and realtor dashboard | Pending |
| 8 | Integration testing and documentation | Pending |

## Milestone 1 deliverables

- [x] Initialize the Next.js App Router with strict TypeScript, Tailwind CSS, ESLint, and pnpm.
- [x] Add Zod, Vitest, and tsx. Commit the pnpm lockfile with the project.
- [x] Configure the path alias, development scripts, and homepage smoke test.
- [x] Document the planned layout and keep secrets, local datasets, and private notes out of Git.
- [x] Verify lint, type checking, tests, and a production build.

## Milestone 3A deliverables

- [x] Implement and verify an offline pipeline and CLI using synthetic HTML.
- [x] Cover validation and exclusion rules with tests and document provisional decisions in [docs/decisions.md](docs/decisions.md).
- [ ] Obtain permission for automated access and data reuse before live integration.
- [ ] Verify compatibility with the authorized source and manually verify extraction against 20 permitted records. Historical notices may count toward extraction accuracy.

## Milestone 4A verification

The properties migration was applied to a disposable local **PostgreSQL 18.7** cluster using Ubuntu build `18.7-0ubuntu0.26.04.1`. The runner used a private Unix socket and synthetic records. It stopped and removed the test cluster after execution.

| Database check | Observed result |
| --- | --- |
| Source identity | A second row with the same source and `0007` failed the source unique index. `7` remained distinct. The same ID was accepted under another source. Missing and explicit null IDs did not enter the source index. |
| Canonical address identity | A case- and whitespace-variant address in the same municipality and province failed the address unique index. The same street address was accepted in a different municipality or province. Unit 101 and Unit 102 both inserted. An alternate spelling for Unit 101 failed, and the original display address remained intact. |
| Defaults and integrity | The database supplied UUIDs, pending review, private realtor-only visibility, and active property status. Optional distress fields defaulted to null. Price per square foot was generated and recalculated after updates. The tests exercised rejected prices, area, scores, negative arrears, malformed signal data, provenance shape, duplicate slugs, and default-deny reads under row-level security. |
| Same record, A commits | A returned one ID and held its transaction open. The observer verified B was blocked by A before releasing it. B then returned zero rows and A's ID survived. |
| Same record, A rolls back | The observer again verified B was blocked by A. B then returned a new ID and only B's row survived. |
| Independent concurrent identity checks | Repeated the commit race with distinct slugs and just one shared identity at a time. Both the source-only and address-only conflicts blocked B, returned zero rows after A committed, and left one row. |

From the repository root, run as a non-root user with Python 3 and PostgreSQL 16 or later server and client tools on `PATH`. PostgreSQL 18.7 was the version tested.

```sh
# For package layouts where PostgreSQL server tools are outside PATH
export PATH="/usr/lib/postgresql/18/bin:$PATH"
python3 tests/database/test_properties.py

pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

The database runner initializes its own cluster and uses no pre-existing database connection settings. Test timeouts bound both SQL execution and waits for concurrent sessions. The same runner also exercises the single-record service described below.

## Single-record ingestion verification

The database runner exercised `ingestOne` on PostgreSQL 18.7 with synthetic records. Run `python3 tests/database/test_properties.py` from the repository root after installing the pnpm dependencies and putting PostgreSQL server and client tools on `PATH`.

| Scenario | Observed result |
| --- | --- |
| A · Same notice, equivalent data | `skipped`. The approved row and its original display address were unchanged. |
| B · Same notice, changed price | `updated`. The same row recorded the new price and returned to pending. The server-owned distress score was unchanged. |
| C · New property | `created`. The new row used pending and private realtor-only defaults and preserved the text source ID. |
| D · Same source and address, different notice ID | `rejected` because replacement was unknown. The existing row was unchanged. |
| E · Source and address match different rows | `rejected`. Full snapshots of both rows remained equal. |
| F · Different source at the same address | Equivalent business facts returned `skipped`. Conflicting facts or substantive notes returned `rejected`. Original provenance and approval were unchanged in both cases. |
| Cross-day re-observation | `skipped`. The approved row remained unchanged when both the signal's observation date and the generated note's observation date moved to the next UTC day. |
| Slug collision | Two different properties were created. The second slug received a numeric suffix. |
| Concurrent ingest | Two independent connections returned `created` and `skipped` with the same property ID. Exactly one row persisted. The test held A at commit and confirmed B was blocked by A before releasing A. |
| Commit failure | A deferred error rejected the call and no row persisted. The pool connection remained usable. |

HTTP, API keys, batch auditing, and dry-run remain pending. The business comparison and ambiguous identity rules are recorded in [ADR-012](docs/decisions.md#adr-012--single-record-ingestion-and-business-equivalence).

## Pending decisions

- Review the [data source research](docs/data-source-research.md) and obtain permission for automated access and dashboard reuse before collecting property records.
- Decide the data retention rules, hosting environment, schema, and ingestion contract in the relevant milestones.
- Define authentication, deduplication, audit events, and reviewer permissions before implementing those workflows.

## Pending ingestion and review design

- Align the provisional scraper payloads with the assignment's batch API contract.
- Share ingestion schemas between the scraper and server.
- Implement canonical address normalization separately from display address formatting.

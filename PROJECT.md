# Project roadmap

| # | Milestone | Status |
| --- | --- | --- |
| 1 | Project initialization | Complete |
| 2 | Public data source research and compliance | Research complete, source permission pending |
| 3 | Scraper implementation | 3A offline pipeline complete; live integration pending |
| 4 | Database schema and migrations | Pending |
| 5 | Ingestion API | Pending |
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

## Pending decisions

- Review the [data source research](docs/data-source-research.md) and obtain permission for automated access and dashboard reuse before collecting property records.
- Decide the data retention rules, hosting environment, schema, and ingestion contract in the relevant milestones.
- Define authentication, deduplication, audit events, and reviewer permissions before implementing those workflows.

## Pending ingestion and review design

- Align the provisional scraper payloads with the assignment's batch API contract.
- Share ingestion schemas between the scraper and server.
- Separate business changes from observation metadata.
- Keep existing approval when a record is merely re-observed.
- Implement canonical address normalization separately from display address formatting.

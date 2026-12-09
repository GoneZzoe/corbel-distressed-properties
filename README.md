# Corbel Distressed Properties

An independent internship practice project for Corbel, a Canadian real estate platform. The long-term goal is to collect permitted public distressed property data, validate and store it, and display manually approved properties for realtors.

## Local setup

Use Node.js 24 and pnpm 12.28.0. Milestone 1 requires no environment variables or database.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Use `pnpm test:watch` to re-run tests as files change. Use `pnpm start` after `pnpm build` to serve the production build locally.

## Offline tax-sale pipeline

Use the synthetic fixture to demonstrate extraction and aggregate reporting.

```sh
pnpm scrape --input tests/fixtures/synthetic-tax-sale.html --dry-run
pnpm scrape --input tests/fixtures/synthetic-tax-sale.html --output data/output.json
```

Dry-run reads the local HTML and prints aggregate counts. It does not create files or call a network service. Normal execution writes a JSON array of provisional ingestion payloads to a new file. The CLI refuses to overwrite an existing output. Use an unused output filename for repeat runs. The `data/` directory is ignored by Git.

The pipeline reads a local file, parses versioned synthetic markup, normalizes fields, validates candidates, maps eligible rows to payloads, and builds the report. The synthetic address grammar recognizes a single numbered street address with a supported suffix and preserves explicitly marked units. Prices must be positive CAD values with at most two decimal places and valid thousands grouping. The CLI uses the current time for expiry and treats an offset-bearing advertised deadline as exclusive. Date-only deadlines are ineligible because they provide no cutoff time.

An explicit tax-sale classification or a published positive delinquent tax balance is required for eligibility. An explicit tax-sale classification produces one `tax_sale` signal for an eligible item. Its `observed_at` is the UTC date the pipeline read the evidence. The source publication date remains separate in `published_on`.

### Counting rules

- `pagesRead` is the number of successfully parsed input pages. Each successful CLI run reads one page. An unexpected HTML structure fails the run with an error.
- `recordsFound` counts tender items, including repeated rows. Multiple parcels sharing one tender count as one item.
- `missingAddresses` includes missing and ambiguous civic addresses. `missingPrices` counts blank minimum tenders. `invalidPrices` counts provided minimum tenders that are malformed, out of range, zero, or negative.
- `invalidRecords` counts rows with invalid metadata or malformed or negative optional financial amounts. `duplicateRecords` counts occurrences after the first under the same municipality, notice reference, and item reference. Rows with invalid notice identifiers or malformed or repeated supplied parcel references are rejected individually before grouping. Parcel references may be absent. `conflictingRecords` counts every row in a group whose normalized records disagree.
- `missingDistressEvidence` counts items without either qualifying form of explicit distress evidence.
- `expiredNotices`, `withdrawnNotices`, and `unverifiedNotices` count tender items with those conditions. Rows can contribute to several reason counts. Each row counts once toward either `eligibleRecords` or `excludedRecords`.
- A payload is an offline candidate. The future server owns approval and visibility and must confirm current source status before display.

The example format is provisional. Compatibility with actual Ontario Gazette HTML, authorization for live automation and reuse, and manual verification against 20 permitted records are outstanding. See [docs/decisions.md](docs/decisions.md) for the provisional payload mapping and decisions.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/app/` | App Router pages and styles |
| `tests/` | Vitest smoke test and future tests |
| `src/components/` | Planned shared UI |
| `src/lib/` | Planned shared utilities |
| `src/server/` | Planned server-only modules |
| `scraper/` | Offline synthetic tax-sale extraction and CLI |
| `supabase/migrations/` | Planned PostgreSQL migrations |
| `docs/private/` | Ignored local notes |

See [PROJECT.md](PROJECT.md) for milestones and pending decisions and [AGENTS.md](AGENTS.md) for project conventions and data-handling requirements.

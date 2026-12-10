# Corbel Distressed Properties

An independent internship practice project for Corbel, a Canadian real estate platform. The long-term goal is to collect permitted public distressed property data, validate and store it, and display manually approved properties for realtors.

## Local setup

Use Node.js 24 and pnpm 12.28.0. The homepage requires no environment variables or database.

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

## Verified Gazette offline extraction

The version-controlled [Ontario Gazette issue 159(46) parser](scraper/gazette/ontario_gazette_159_46.py) supports this PDF issue only. It requires Python 3.10 or newer and `pypdf==6.9.2`. Install the dependency and run the offline report against a locally supplied PDF:

```sh
python3 -m pip install pypdf==6.9.2
python3 scraper/gazette/ontario_gazette_159_46.py /path/to/ontariogazette_159-46.pdf --dry-run
```

For the verified Ontario Gazette Volume 159, Issue 46, dated November 14, 2026, the extraction found 21 notices. Seventeen have a street number, four have no street address, and all 21 have a minimum tender amount. No minimum tender amount was missing.

I reran the parser under WSL2 using the user-provided PDF. Its 21 JSON records matched the ZIP's reference JSON row by row, including order, fields, and values. The only byte-level difference was line endings, CRLF in the ZIP and LF in the rerun. The user's separate manual comparison against the original PDF verified all 21 notices and found no discrepancies. These are separately recorded checks. The parser, supported issue, dependency, and aggregate results are public project files. The source PDF and item-level real records, comparison sheet, and reference archive remain in ignored `docs/private/` and are not included in the repository.

### Counting rules

- `pagesRead` is the number of successfully parsed input pages. Each successful CLI run reads one page. An unexpected HTML structure fails the run with an error.
- `recordsFound` counts tender items, including repeated rows. Multiple parcels sharing one tender count as one item.
- `missingAddresses` includes missing and ambiguous civic addresses. `missingPrices` counts blank minimum tenders. `invalidPrices` counts provided minimum tenders that are malformed, out of range, zero, or negative.
- `invalidRecords` counts rows with invalid metadata or malformed or negative optional financial amounts. `duplicateRecords` counts occurrences after the first under the same municipality, notice reference, and item reference. Rows with invalid notice identifiers or malformed or repeated supplied parcel references are rejected individually before grouping. Parcel references may be absent. `conflictingRecords` counts every row in a group whose normalized records disagree.
- `missingDistressEvidence` counts items without either qualifying form of explicit distress evidence.
- `expiredNotices`, `withdrawnNotices`, and `unverifiedNotices` count tender items with those conditions. Rows can contribute to several reason counts. Each row counts once toward either `eligibleRecords` or `excludedRecords`.
- A payload is an offline candidate. The future server owns approval and visibility and must confirm current source status before display.

The CLI writes the offline payload format. The separate `pnpm scrape:submit` command uses `mapIngestRequest` to map an eligible batch from one synthetic source and send it to the loopback API. The mapper derives a stable source ID from the municipality, notice reference, and item reference, preserving identifier case and leading zeros in the references. Compatibility with actual Ontario Gazette HTML, authorization for live automation and reuse, and manual verification against 20 permitted records are outstanding.

## End-to-end synthetic demo

Run the whole synthetic workflow interactively with one command:

```sh
./scripts/demo-synthetic.sh
```

The script creates a temporary PostgreSQL database, applies migrations, creates a synthetic ingestion key, starts the site in local public demo mode, runs scraper dry-run and two API submissions, then automatically approves all saved rows from the synthetic demo source in that temporary database. Open the displayed `/realtor` URL directly. No sign-in is needed. The API still saves new records as pending. Press Ctrl-C in the script terminal when finished. It stops the server and deletes the temporary database. Stop any other `next dev` process in this checkout before starting the script.

You can still follow the manual steps below when you want to inspect each stage separately.

Run this from the repository root in a dedicated Bash shell with Node.js 24, pnpm, and PostgreSQL 16 or later server and client tools on `PATH`. Run `pnpm install --frozen-lockfile` first. The temporary cluster uses a private Unix socket and is only for the synthetic fixture. The demo uses port 3100. Change `demo_port` if it is already in use.

On Debian or Ubuntu, PostgreSQL server tools are often installed outside the default `PATH`. The script checks `/usr/lib/postgresql/*/bin` automatically. If your PostgreSQL tools are installed elsewhere, add their directory before running the script, for example `export PATH="/usr/lib/postgresql/18/bin:$PATH"`.

```bash
demo_dir=$(mktemp -d /tmp/corbel-demo.XXXXXX)
demo_port=3100
initdb -D "$demo_dir/db" -U postgres -A trust || exit 1
pg_ctl -D "$demo_dir/db" -l "$demo_dir/postgres.log" \
  -o "-c listen_addresses= -k $demo_dir" -w start || exit 1
trap 'if [ -n "${demo_server:-}" ]; then kill "$demo_server"; wait "$demo_server" 2>/dev/null || true; fi; pg_ctl -D "$demo_dir/db" -m fast -w stop' EXIT

demo_url="postgresql://postgres@localhost/postgres?host=$demo_dir"
for migration in supabase/migrations/*.sql; do
  psql "$demo_url" -v ON_ERROR_STOP=1 -f "$migration" || exit 1
done
export INGEST_DATABASE_URL="$demo_url" APPROVAL_DATABASE_URL="$demo_url" REALTOR_DATABASE_URL="$demo_url"
export REALTOR_DEMO_REALTOR_PASSWORD="$(node -p 'require("node:crypto").randomBytes(24).toString("base64url")')"
export REALTOR_DEMO_VIEWER_PASSWORD="$(node -p 'require("node:crypto").randomBytes(24).toString("base64url")')"
export INGEST_API_KEY="$(node -p 'require("node:crypto").randomBytes(32).toString("base64url")')"
key_hash=$(node -p 'require("node:crypto").createHash("sha256").update(process.env.INGEST_API_KEY).digest("hex")')
psql "$demo_url" -v ON_ERROR_STOP=1 -v key_hash="$key_hash" <<'SQL' || exit 1
insert into public.ingestion_api_keys (source, key_hash)
values ('synthetic_ontario_tax_sale', decode(:'key_hash', 'hex'));
SQL
unset key_hash

env -u INGEST_API_KEY node node_modules/next/dist/bin/next dev --webpack \
  --hostname 127.0.0.1 --port "$demo_port" >"$demo_dir/next.log" 2>&1 &
demo_server=$!
```

Once the server reports ready in `"$demo_dir/next.log"`, run these in the same shell. The first command prints only the offline report. Each `scrape:submit` invocation explicitly sends a real batch and prints the HTTP status and ordered outcomes. The key comes from the shell environment. The submission command defaults to port 3000 and always uses IPv4 loopback.

```bash
fixture=tests/fixtures/synthetic-tax-sale.html
pnpm scrape --input "$fixture" --dry-run
pnpm scrape:submit --input "$fixture" --port "$demo_port"
pnpm scrape:submit --input "$fixture" --port "$demo_port"
```

Use the review commands below to view and approve one row. Then open `http://127.0.0.1:3100/realtor` and sign in as `realtor` with the generated realtor password, or verify the HTTP response in the same shell without printing the password:

```bash
printf 'user = "realtor:%s"\n' "$REALTOR_DEMO_REALTOR_PASSWORD" |
  curl --config - --silent --show-error --output "$demo_dir/realtor.html" \
    --write-out 'HTTP %{http_code}\n' "http://127.0.0.1:$demo_port/realtor"
```

The HTML contains the one approved property, marked as synthetic. Exit the shell when finished to stop the demo services. [View the synthetic realtor screenshot](docs/images/realtor-synthetic.png).

## Verified data workflows

The two verified workflows have separate inputs and purposes:

1. **User-provided real Gazette PDF → offline extraction → manual verification.** Run only the issue-specific offline parser above, compare each extracted notice with the PDF, and record discrepancies for review. This workflow does not send real records to the ingestion API or display them on the dashboard.
2. **Synthetic fixture → ingestion API → PostgreSQL → manual approval → `/realtor`.** Follow the synthetic demo below. It uses generated local credentials and marked synthetic fixture records to exercise persistence, approval, and realtor visibility.

## Batch ingestion API

Apply the SQL files in `supabase/migrations/` in order to a dedicated development database. Set `INGEST_DATABASE_URL` locally for the server-side ingestion role. That role needs to read key rows, read and write properties, and append request audits. Configure its privileges and row-level security access for these tables before serving requests.

Provision a separate key per scraper as an operator. Generate a secret with `randomBytes(32).toString("base64url")` and deliver it to the scraper via its secret store. Hash the emitted string with `createHash("sha256").update(secret).digest()`. Insert the raw 32-byte digest as `key_hash` and the scraper's source as `source` in `public.ingestion_api_keys`. To revoke a key, set its `revoked_at` to the current time by its row ID. Keep revoked rows for audit references.

Send `POST /api/ingest/distressed` with `Authorization: Bearer <key>` and a JSON body containing `source`, a boolean `dry_run`, and `properties` with 1 to 100 entries. The [shared schema](src/lib/ingestion-schema.ts) defines the fields. The required property fields are `title`, `location`, `address`, `city`, `state`, `price`, and `beds`. The server supplies source, approval, visibility, and scoring. Unknown fields, including client-supplied approval and visibility fields, reject their item.

- **200** returns `request_id`, `dry_run`, `counts`, and ordered `results`. Each result includes `source_id`, `status`, and `reason`. A missing or invalid source ID appears as JSON `null`.
- **400** indicates an invalid JSON body or envelope. **401** indicates a missing, invalid, or revoked key. **403** indicates a source mismatch. **500** indicates a server failure. These responses include only `request_id` and `error`.
- A dry-run executes the same classification against transactional state, including changes predicted for earlier items in the batch. It rolls back property writes and records the predicted counts separately. An omitted or null `tender_deadline_at` preserves an already known deadline.

Run `python3 tests/database/test_properties.py` with the PostgreSQL server and client tools on `PATH` to exercise the route over local HTTP using a disposable database and synthetic fixtures.

## Local review and realtor dashboard

Apply the migrations in order, then point `APPROVAL_DATABASE_URL` at the local review database in the shell running the CLI. Use a database role that can read pending rows and update `approval_status`, with the corresponding row-level security access. After ingesting your synthetic record, run:

```sh
pnpm review:properties list
read -r -p 'Pending property ID: ' property_id
pnpm review:properties view "$property_id"
read -r -p 'Reviewed review_version: ' review_version
pnpm review:properties approve "$property_id" "$review_version"
```

Review the address, CAD minimum tender, evidence, source link, and deadline before approving. Copy the `review_version` from the view you reviewed. If the CLI reports that the property changed or is no longer pending, list and view the pending record again before deciding.

For the dashboard, set `REALTOR_DATABASE_URL` to a local database connection with read-only access to the properties used by the dashboard and the required row-level security access. Configure distinct `REALTOR_DEMO_REALTOR_PASSWORD` and `REALTOR_DEMO_VIEWER_PASSWORD` values of at least 16 characters in your local server environment. Start `pnpm dev --hostname 127.0.0.1` and open `http://127.0.0.1:3000/realtor`. Use the username `realtor` or `viewer` and the corresponding password in the browser's Basic authentication prompt. The viewer receives HTTP 403. Requests without valid credentials receive HTTP 401. The CLI uses the local database role independently of dashboard credentials.

This Basic authentication setup is for loopback demos with synthetic data. It uses shared role credentials with no per-user identity, individual revocation, or approval attribution. Replace it with verified individual sessions and enforce HTTPS before deploying a shared dashboard. Browser Basic credentials may remain active until the browser session closes.

Each page request checks the caller and queries current eligibility. Approved, active, private realtor-only rows appear until their stored deadline, which is displayed in UTC. Rows with no known deadline stay in the database for follow-up. The page separates the advertised CAD minimum tender from published tax arrears.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/app/` | App Router pages, styles, and HTTP routes |
| `tests/` | Vitest tests and PostgreSQL integration suites |
| `src/components/` | Planned shared UI |
| `src/lib/` | Shared ingestion schemas |
| `src/server/` | Server-only database and ingestion logic |
| `scraper/` | Offline synthetic tax-sale extraction and CLI |
| `supabase/migrations/` | PostgreSQL migrations |
| `docs/private/` | Ignored local notes |

See [PROJECT.md](PROJECT.md) for milestones and pending decisions and [AGENTS.md](AGENTS.md) for project conventions and data-handling requirements.

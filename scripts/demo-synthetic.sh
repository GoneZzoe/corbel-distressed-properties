#!/usr/bin/env bash
set -Eeuo pipefail

repo_root=$(git rev-parse --show-toplevel)
cd "$repo_root"

demo_port=${DEMO_PORT:-3100}
if ! [[ "$demo_port" =~ ^[0-9]+$ ]] || (( demo_port < 1 || demo_port > 65535 )); then
  printf 'DEMO_PORT must be a TCP port from 1 to 65535.\n' >&2
  exit 2
fi

if ! command -v initdb >/dev/null 2>&1; then
  for postgres_bin in /usr/lib/postgresql/*/bin; do
    if [[ -x "$postgres_bin/initdb" && -x "$postgres_bin/pg_ctl" && -x "$postgres_bin/psql" ]]; then
      PATH="$postgres_bin:$PATH"
    fi
  done
  export PATH
fi

for command in initdb pg_ctl psql pnpm node curl; do
  if ! command -v "$command" >/dev/null 2>&1; then
    printf 'Required command not found: %s. Install PostgreSQL server/client tools, or add their bin directory to PATH.\n' "$command" >&2
    exit 2
  fi
done

demo_dir=$(mktemp -d /tmp/corbel-demo.XXXXXX)
demo_server=""
cleanup() {
  exit_code=$?
  trap - EXIT INT TERM
  if [[ -n "$demo_server" ]] && kill -0 "$demo_server" 2>/dev/null; then
    kill "$demo_server" 2>/dev/null || true
    wait "$demo_server" 2>/dev/null || true
  fi
  if [[ -f "$demo_dir/db/postmaster.pid" ]]; then
    pg_ctl -D "$demo_dir/db" -m fast -w stop >/dev/null || true
  fi
  rm -rf -- "$demo_dir"
  exit "$exit_code"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

initdb -D "$demo_dir/db" -U postgres -A trust
pg_ctl -D "$demo_dir/db" -l "$demo_dir/postgres.log" \
  -o "-c listen_addresses= -k $demo_dir" -w start

demo_url="postgresql://postgres@localhost/postgres?host=$demo_dir"
for migration in supabase/migrations/*.sql; do
  psql "$demo_url" -v ON_ERROR_STOP=1 -f "$migration"
done

export INGEST_DATABASE_URL="$demo_url"
export APPROVAL_DATABASE_URL="$demo_url"
export REALTOR_DATABASE_URL="$demo_url"
export DEMO_PUBLIC_REALTOR=true
export INGEST_API_KEY=${INGEST_API_KEY:-$(node -p 'require("node:crypto").randomBytes(32).toString("base64url")')}

key_hash=$(node -p 'require("node:crypto").createHash("sha256").update(process.env.INGEST_API_KEY).digest("hex")')
psql "$demo_url" -v ON_ERROR_STOP=1 -v key_hash="$key_hash" <<'SQL'
insert into public.ingestion_api_keys (source, key_hash)
values ('synthetic_ontario_tax_sale', decode(:'key_hash', 'hex'));
SQL
unset key_hash

env -u INGEST_API_KEY node node_modules/next/dist/bin/next dev --webpack \
  --hostname 127.0.0.1 --port "$demo_port" >"$demo_dir/next.log" 2>&1 &
demo_server=$!

printf 'Starting local site'
ready=0
for _ in {1..60}; do
  if grep -q "Another next dev server is already running" "$demo_dir/next.log" 2>/dev/null; then
    printf '\nAnother Next.js dev server is using this checkout. Stop it, then rerun this demo.\n' >&2
    cat "$demo_dir/next.log" >&2
    exit 1
  fi
  if curl --silent --fail "http://127.0.0.1:$demo_port/" >/dev/null; then
    ready=1
    break
  fi
  if ! kill -0 "$demo_server" 2>/dev/null; then
    printf '\nNext.js exited during startup. See %s/next.log\n' "$demo_dir" >&2
    cat "$demo_dir/next.log" >&2
    exit 1
  fi
  printf '.'
  sleep 1
done
printf '\n'
if (( ! ready )); then
  printf 'Timed out waiting for the local site. See %s/next.log\n' "$demo_dir" >&2
  exit 1
fi

fixture=tests/fixtures/synthetic-tax-sale.html
printf '\nOffline scraper report\n'
pnpm scrape --input "$fixture" --dry-run

printf '\nFirst API submission\n'
pnpm scrape:submit --input "$fixture" --port "$demo_port"
printf '\nRepeat API submission\n'
pnpm scrape:submit --input "$fixture" --port "$demo_port"

printf '\nApproving saved synthetic properties for this local demo\n'
psql "$demo_url" -v ON_ERROR_STOP=1 <<'SQL'
update public.properties
set approval_status = 'approved'
where approval_status = 'pending'
  and market_metrics ->> 'source' = 'synthetic_ontario_tax_sale';
SQL

printf '\nOpen http://127.0.0.1:%s/realtor to view the synthetic properties.\n' "$demo_port"
printf 'Press Ctrl-C here to stop the site and remove the temporary database.\n'
wait "$demo_server"

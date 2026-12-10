begin;

create table public.ingestion_api_keys (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source ~ '^[A-Za-z0-9_-]{1,100}$'),
  key_hash bytea not null unique check (octet_length(key_hash) = 32),
  revoked_at timestamptz
);

create table public.ingestion_requests (
  request_id uuid primary key,
  recorded_at timestamptz not null default clock_timestamp(),
  source text,
  key_id uuid references public.ingestion_api_keys (id),
  dry_run boolean,
  result text not null check (result in ('committed', 'predicted', 'unauthorized', 'forbidden', 'invalid_request', 'server_error')),
  created_count integer not null check (created_count >= 0),
  updated_count integer not null check (updated_count >= 0),
  skipped_count integer not null check (skipped_count >= 0),
  rejected_count integer not null check (rejected_count >= 0)
);

alter table public.ingestion_api_keys enable row level security;
alter table public.ingestion_requests enable row level security;
revoke all on public.ingestion_api_keys, public.ingestion_requests from public;

commit;

alter table public.properties
  add column review_version uuid not null default gen_random_uuid();

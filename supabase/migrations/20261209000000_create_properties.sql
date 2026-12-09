begin;

create function public.property_identity_text(value text)
returns text
language sql immutable strict parallel safe
set search_path = pg_catalog
as $$
  select lower(btrim(regexp_replace(value collate "C", '[[:space:]]+', ' ', 'g')));
$$;

create function public.property_identity_province(value text)
returns text
language sql immutable strict parallel safe
set search_path = pg_catalog
as $$
  select case public.property_identity_text(value)
    when 'alberta' then 'ab'
    when 'british columbia' then 'bc'
    when 'manitoba' then 'mb'
    when 'new brunswick' then 'nb'
    when 'newfoundland and labrador' then 'nl'
    when 'northwest territories' then 'nt'
    when 'nova scotia' then 'ns'
    when 'nunavut' then 'nu'
    when 'ontario' then 'on'
    when 'prince edward island' then 'pe'
    when 'quebec' then 'qc'
    when 'québec' then 'qc'
    when 'quÉbec' then 'qc'
    when 'saskatchewan' then 'sk'
    when 'yukon' then 'yt'
    else public.property_identity_text(value)
  end;
$$;

create function public.property_identity_address(value text)
returns text
language sql immutable strict parallel safe
set search_path = pg_catalog
as $$
  select case
    when starts_at_unit is not null then starts_at_unit[2] || ', unit ' || starts_at_unit[1]
    when ends_at_unit is not null then ends_at_unit[1] || ', unit ' || ends_at_unit[2]
    else address
  end
  from (select public.property_identity_text(value) collate "C" as address) normalized
  cross join lateral (
    select
      regexp_match(address, '^(?:unit|apt\.?|suite) ([a-z0-9]+),? ([1-9][0-9]*[a-z]? .+)$') as starts_at_unit,
      regexp_match(address, '^([1-9][0-9]*[a-z]? .+?)(?: *, *| +)(?:(?:unit|apt\.?|suite) |# *)([a-z0-9]+)$') as ends_at_unit
  ) parts;
$$;

create function public.property_signal_list_valid(signals jsonb, foreclosure boolean)
returns boolean
language sql stable strict
set search_path = pg_catalog
as $$
  select case
    when jsonb_typeof(signals) <> 'array' then false
    else not exists (
      select 1
      from jsonb_array_elements(signals) as elements(item)
      where (
        jsonb_typeof(item) = 'object'
        and jsonb_typeof(item -> 'type') = 'string'
        and btrim(item ->> 'type') <> ''
        and (not foreclosure or item ->> 'type' in ('power_of_sale', 'tax_sale'))
        and jsonb_typeof(item -> 'source_url') = 'string'
        and item ->> 'source_url' ~ '^https?://[^[:space:]]+$'
        and jsonb_typeof(item -> 'observed_at') = 'string'
        and item ->> 'observed_at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and pg_input_is_valid(item ->> 'observed_at', 'date')
      ) is not true
    )
  end;
$$;

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  location text not null,
  slug text not null unique,
  price numeric not null
    constraint properties_price_valid check (price > 0 and price < 'Infinity'::numeric),
  beds text not null,
  address text not null,
  city text not null,
  state text not null,
  zip text,
  latitude numeric constraint properties_latitude_valid check (latitude between -90 and 90),
  longitude numeric constraint properties_longitude_valid check (longitude between -180 and 180),
  area integer constraint properties_area_valid check (area > 0),
  price_per_sqft numeric generated always as (price / nullif(area, 0)) stored,
  visibility_level text not null default 'realtor_only',
  is_private boolean not null default true,
  approval_status text not null default 'pending',
  property_status text not null default 'active',
  market_metrics jsonb not null,
  distressed_score numeric
    constraint properties_distressed_score_valid check (distressed_score between 0 and 100),
  distressed_notes text,
  delinquent_tax_balance numeric
    constraint properties_delinquent_tax_balance_valid
      check (delinquent_tax_balance >= 0 and delinquent_tax_balance < 'Infinity'::numeric),
  pre_foreclosure_signals jsonb
    constraint properties_pre_foreclosure_signals_valid
      check (public.property_signal_list_valid(pre_foreclosure_signals, true)),
  utility_shutoff_indicators jsonb
    constraint properties_utility_shutoff_indicators_valid
      check (public.property_signal_list_valid(utility_shutoff_indicators, false)),
  vacancy_score numeric
    constraint properties_vacancy_score_valid check (vacancy_score between 0 and 100),
  constraint properties_required_text_nonblank check (
    public.property_identity_text(title) <> ''
    and public.property_identity_text(location) <> ''
    and public.property_identity_text(slug) <> ''
    and public.property_identity_text(beds) <> ''
    and public.property_identity_text(address) <> ''
    and public.property_identity_text(city) <> ''
  ),
  constraint properties_province_valid check (
    public.property_identity_province(state) in ('ab', 'bc', 'mb', 'nb', 'nl', 'ns', 'nt', 'nu', 'on', 'pe', 'qc', 'sk', 'yt')
  ),
  constraint properties_market_metrics_valid check ((
    jsonb_typeof(market_metrics) = 'object'
    and jsonb_typeof(market_metrics -> 'source') = 'string'
    and market_metrics ->> 'source' ~ '^[^[:space:]](?:.*[^[:space:]])?$'
    and (
      market_metrics ->> 'source_id' is null
      or (jsonb_typeof(market_metrics -> 'source_id') = 'string'
          and market_metrics ->> 'source_id' ~ '^[^[:space:]](?:.*[^[:space:]])?$')
    )
    and (
      market_metrics ->> 'source_url' is null
      or (jsonb_typeof(market_metrics -> 'source_url') = 'string'
          and market_metrics ->> 'source_url' ~ '^https?://[^[:space:]]+$')
    )
  ) is true)
);

create unique index properties_source_identity_uidx on public.properties (
  (market_metrics ->> 'source') collate "C",
  (market_metrics ->> 'source_id') collate "C"
) where market_metrics ->> 'source_id' is not null;

create unique index properties_address_identity_uidx on public.properties (
  public.property_identity_province(state) collate "C",
  public.property_identity_text(city) collate "C",
  public.property_identity_address(address) collate "C"
);

alter table public.properties enable row level security;
revoke all on public.properties from public;

commit;

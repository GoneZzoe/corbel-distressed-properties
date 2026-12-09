\set ON_ERROR_STOP on

create function pg_temp.insert_property(
  key text,
  civic_address text,
  municipality text,
  province text,
  metrics jsonb
) returns uuid
language sql
as $$
  insert into public.properties (title, location, slug, price, beds, address, city, state, market_metrics)
  values ('Synthetic title', 'Synthetic location', key, 120000, 'unknown', civic_address, municipality, province, metrics)
  returning id;
$$;

create function pg_temp.expect_failure(statement text, expected_state text, expected_constraint text)
returns void
language plpgsql
as $$
declare
  actual_state text;
  actual_constraint text;
begin
  execute statement;
  raise exception 'Expected SQLSTATE % from %', expected_state, expected_constraint;
exception when others then
  get stacked diagnostics actual_state = returned_sqlstate, actual_constraint = constraint_name;
  if actual_state <> expected_state or actual_constraint <> expected_constraint then
    raise;
  end if;
end;
$$;

do $$
declare
  property public.properties%rowtype;
begin
  perform pg_temp.insert_property('synthetic-identity-base', '12 Fable Street', 'Fiction Borough', 'ON',
    '{"source":"synthetic-feed","source_id":"0007","source_url":"https://gazette.example/notice"}');
  select * into strict property from public.properties where slug = 'synthetic-identity-base';
  if property.id is null or property.price_per_sqft is not null
     or property.market_metrics ->> 'source_id' <> '0007'
     or property.approval_status <> 'pending' or not property.is_private
     or property.visibility_level <> 'realtor_only' or property.property_status <> 'active'
     or num_nonnulls(property.distressed_score, property.distressed_notes, property.delinquent_tax_balance,
                    property.pre_foreclosure_signals, property.utility_shutoff_indicators, property.vacancy_score) <> 0 then
    raise exception 'Unexpected provenance, generated value, or defaults';
  end if;

  update public.properties set area = 1000 where id = property.id returning * into property;
  if property.price_per_sqft is distinct from 120::numeric then
    raise exception 'Generated price per square foot did not update';
  end if;
  update public.properties set price = 150000 where id = property.id returning * into property;
  if property.price_per_sqft is distinct from 150::numeric then
    raise exception 'Generated price per square foot did not recalculate after a price change';
  end if;

  -- Isolate each unique identity by changing the other one and the slug.
  perform pg_temp.expect_failure(
    $sql$select pg_temp.insert_property('synthetic-duplicate-feed', '17 Fiction Street', 'Fiction Borough', 'ON',
      '{"source":"synthetic-feed","source_id":"0007"}')$sql$,
    '23505', 'properties_source_identity_uidx');
  perform pg_temp.insert_property('synthetic-other-feed', '17 Fiction Street', 'Fiction Borough', 'ON',
    '{"source":"second-synthetic-feed","source_id":"0007"}');
  perform pg_temp.insert_property('synthetic-unpadded-id', '18 Fiction Street', 'Fiction Borough', 'ON',
    '{"source":"synthetic-feed","source_id":"7"}');
  perform pg_temp.expect_failure(
    $sql$select pg_temp.insert_property('synthetic-duplicate-address', ' 12   fable street ', ' fiction  borough ', ' Ontario ',
      '{"source":"second-synthetic-feed","source_id":"0009"}')$sql$,
    '23505', 'properties_address_identity_uidx');
  perform pg_temp.insert_property('synthetic-different-town', '12 Fable Street', 'Imaginary Borough', 'ON',
    '{"source":"synthetic-feed"}');
  perform pg_temp.insert_property('synthetic-different-province', '12 Fable Street', 'Fiction Borough', 'Québec',
    '{"source":"synthetic-feed"}');
  perform pg_temp.expect_failure(
    $sql$select pg_temp.insert_property('synthetic-qc-alias', '12 Fable Street', 'Fiction Borough', 'QC',
      '{"source":"synthetic-feed"}')$sql$,
    '23505', 'properties_address_identity_uidx');
  perform pg_temp.expect_failure(
    $sql$select pg_temp.insert_property('synthetic-identity-base', '99 Fable Street', 'Fiction Borough', 'ON',
      '{"source":"synthetic-feed"}')$sql$,
    '23505', 'properties_slug_key');

  perform pg_temp.insert_property('synthetic-unit-101', 'Unit 101, 42 Dream Street', 'Fiction Borough', 'ON',
    '{"source":"synthetic-feed"}');
  perform pg_temp.insert_property('synthetic-unit-102', '42 Dream Street, Unit 102', 'Fiction Borough', 'ON',
    '{"source":"synthetic-feed","source_id":null}');
  perform pg_temp.expect_failure(
    $sql$select pg_temp.insert_property('synthetic-unit-alias', '42 DREAM STREET #101', 'fiction borough', 'ontario',
      '{"source":"synthetic-feed"}')$sql$,
    '23505', 'properties_address_identity_uidx');
  if not exists (
    select 1 from public.properties
    where slug = 'synthetic-unit-101' and address = 'Unit 101, 42 Dream Street'
  ) then
    raise exception 'The displayed address was modified';
  end if;
  raise notice 'Verified defaults, generated price, both unique identities, and distinct municipalities and units';
end;
$$;

do $$
declare
  property uuid;
begin
  property := pg_temp.insert_property('synthetic-constraints', '91 Pretend Road', 'Fiction Borough', 'ON',
    '{"source":"synthetic-feed"}');
  perform pg_temp.expect_failure(format('update public.properties set price = 0 where id = %L', property),
    '23514', 'properties_price_valid');
  perform pg_temp.expect_failure(format('update public.properties set price = %L::numeric where id = %L', 'NaN', property),
    '23514', 'properties_price_valid');
  perform pg_temp.expect_failure(format('update public.properties set area = 0 where id = %L', property),
    '23514', 'properties_area_valid');
  perform pg_temp.expect_failure(format('update public.properties set distressed_score = 101 where id = %L', property),
    '23514', 'properties_distressed_score_valid');
  perform pg_temp.expect_failure(format('update public.properties set vacancy_score = -1 where id = %L', property),
    '23514', 'properties_vacancy_score_valid');
  perform pg_temp.expect_failure(format('update public.properties set delinquent_tax_balance = -1 where id = %L', property),
    '23514', 'properties_delinquent_tax_balance_valid');
  perform pg_temp.expect_failure(format('update public.properties set market_metrics = %L where id = %L',
    '{"source":"synthetic-feed","source_id":7}', property), '23514', 'properties_market_metrics_valid');
  perform pg_temp.expect_failure(format('update public.properties set market_metrics = %L where id = %L',
    '{"source_id":"0007"}', property), '23514', 'properties_market_metrics_valid');
  perform pg_temp.expect_failure(format('update public.properties set pre_foreclosure_signals = %L where id = %L',
    '[{"type":"tax_sale","source_url":"https://gazette.example/notice","observed_at":"2026-02-30"}]', property),
    '23514', 'properties_pre_foreclosure_signals_valid');
  perform pg_temp.expect_failure(format('update public.properties set utility_shutoff_indicators = %L where id = %L',
    '{"type":"shutoff"}', property), '23514', 'properties_utility_shutoff_indicators_valid');
  update public.properties set
    pre_foreclosure_signals = '[{"type":"tax_sale","source_url":"https://gazette.example/notice","observed_at":"2026-12-08"}]',
    utility_shutoff_indicators = '[]',
    delinquent_tax_balance = 0,
    vacancy_score = 100
    where id = property;
  raise notice 'Verified price, area, score, arrears, provenance, and signal constraints';
end;
$$;

create role synthetic_reader;
grant select on public.properties to synthetic_reader;
set role synthetic_reader;
do $$
begin
  if exists (select 1 from public.properties) then
    raise exception 'Row-level security allowed access without a policy';
  end if;
  raise notice 'Verified default-deny row-level security for a non-owner with select permission';
end;
$$;
reset role;

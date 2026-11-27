-- Keep each retailer's evidence and group its listings under a distinct original identity.
alter table dube_catalog.originals
  alter column house drop not null,
  alter column concentration drop not null,
  alter column family drop not null,
  alter column gender drop not null,
  alter column notes set default '{}',
  alter column description drop not null,
  alter column product_url drop not null,
  alter column image_url drop not null,
  alter column accent drop not null,
  add column identity_status text not null default 'curated'
    check (identity_status in ('curated', 'manufacturer_verified', 'seller_named', 'seller_reference')),
  add column identity_source_url dube_catalog.https_url,
  add constraint dube_original_house check (house is not null or identity_status = 'seller_reference');

update dube_catalog.originals set identity_source_url = product_url;

alter table dube_catalog.import_staging
  drop constraint import_staging_kind_check,
  add constraint import_staging_kind_check
    check (kind in ('manifest', 'brand', 'original', 'listing', 'archive', 'original_link'));

create function dube_catalog.upsert_originals(p_batch text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into dube_catalog.originals (
    id, house, name, concentration, family, gender, notes, description, product_url, image_url, accent,
    identity_status, identity_source_url
  )
  select row_data.id, row_data.house, row_data.name, row_data.concentration, row_data.family, row_data.gender,
    coalesce(row_data.notes, '{}'), row_data.description, row_data.product_url, row_data.image_url, row_data.accent,
    coalesce(row_data.identity_status, 'curated'), coalesce(row_data.identity_source_url, row_data.product_url)
  from dube_catalog.import_staging s
  cross join lateral jsonb_populate_record(null::dube_catalog.originals, s.payload) row_data
  where s.snapshot_hash = p_batch and s.kind = 'original'
  on conflict (id) do update set
    house = excluded.house, name = excluded.name, concentration = excluded.concentration, family = excluded.family,
    gender = excluded.gender, notes = excluded.notes, description = excluded.description,
    product_url = excluded.product_url, image_url = excluded.image_url, accent = excluded.accent,
    identity_status = excluded.identity_status, identity_source_url = excluded.identity_source_url;
$$;

create function dube_catalog.apply_original_links(p_batch text, p_active_snapshot text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  expected jsonb;
  actual jsonb;
  links bigint;
  matched bigint;
begin
  perform pg_advisory_xact_lock(hashtext('dube_catalog.apply_import'));
  select payload -> 'counts' into strict expected
  from dube_catalog.import_staging
  where snapshot_hash = p_batch and kind = 'manifest' and ordinal = 0;

  select jsonb_object_agg(kind, n) into actual
  from (
    select kind, count(*) as n
    from dube_catalog.import_staging
    where snapshot_hash = p_batch and ordinal > 0
    group by kind
  ) totals;

  select count(*), count(distinct l.id) into links, matched
  from dube_catalog.import_staging s
  join dube_catalog.listings l
    on l.brand_id = s.payload ->> 'brand_id' and l.source_key = s.payload ->> 'source_key'
    and l.product_url = s.payload ->> 'product_url' and l.active and l.snapshot_hash = p_active_snapshot
  where s.snapshot_hash = p_batch and s.kind = 'original_link'
    and nullif(btrim(s.payload ->> 'source_target_label'), '') is not null
    and num_nonnulls(s.payload ->> 'original_id', s.payload ->> 'review_reason') = 1;

  if actual is distinct from expected or coalesce((actual ->> 'original')::integer, 0) < 1
      or links < 1 or links <> (actual ->> 'original_link')::bigint or links <> matched
      or links <> (select count(*) from dube_catalog.listings where active)
      or actual - 'original' - 'original_link' <> '{}'::jsonb then
    raise exception 'Original link batch does not cover the exact active listing snapshot';
  end if;

  perform dube_catalog.upsert_originals(p_batch);

  update dube_catalog.listings l set
    original_id = s.payload ->> 'original_id',
    target_version = s.payload ->> 'target_version',
    evidence = l.evidence || jsonb_build_object('original_resolution', jsonb_build_object(
      'source_target_label', s.payload ->> 'source_target_label',
      'resolution_source_url', s.payload ->> 'resolution_source_url',
      'review_reason', s.payload ->> 'review_reason'
    ))
  from dube_catalog.import_staging s
  where s.snapshot_hash = p_batch and s.kind = 'original_link'
    and l.brand_id = s.payload ->> 'brand_id' and l.source_key = s.payload ->> 'source_key' and l.active;

  delete from dube_catalog.import_staging where snapshot_hash = p_batch;
  return actual;
end;
$$;

revoke all on function dube_catalog.upsert_originals(text),
  dube_catalog.apply_original_links(text, text) from public, anon, authenticated, service_role;

create view dube_catalog.original_dupes with (security_invoker = true) as
select
  o.id as original_id,
  o.house as original_house,
  o.name as original_name,
  o.concentration as original_concentration,
  o.identity_status,
  l.id as listing_id,
  b.id as dupe_brand_id,
  b.name as dupe_brand,
  l.name as dupe_name,
  l.format,
  l.mapping_kind,
  l.target_label as seller_target,
  l.target_version as seller_target_version,
  l.top_notes,
  l.heart_notes,
  l.base_notes,
  l.unranked_notes,
  l.product_url as dupe_product_url,
  l.image_url as dupe_image_url,
  l.vendor_rating,
  l.vendor_count,
  l.rating_method,
  l.rating_checked_at
from dube_catalog.originals o
join dube_catalog.listings l on l.original_id = o.id and l.active
join dube_catalog.brands b on b.id = l.brand_id;

create view dube_catalog.originals_with_dupes with (security_invoker = true) as
select
  o.id, o.house, o.name, o.concentration, o.family, o.gender, o.notes, o.description,
  o.product_url, o.image_url, o.accent, o.identity_status, o.identity_source_url,
  count(l.id) as dupe_count,
  count(distinct l.brand_id) as dupe_brand_count
from dube_catalog.originals o
join dube_catalog.listings l on l.original_id = o.id and l.active
group by o.id;

create view dube_catalog.original_mapping_review with (security_invoker = true) as
select l.id, b.name as dupe_brand, l.name as dupe_name, l.target_label as seller_target,
  l.mapping_kind, l.product_url as dupe_product_url,
  l.evidence -> 'original_resolution' ->> 'source_target_label' as resolved_target_label,
  l.evidence -> 'original_resolution' ->> 'resolution_source_url' as resolution_source_url,
  coalesce(l.evidence -> 'original_resolution' ->> 'review_reason',
    case when l.original_id is null then 'Original link missing' else 'Original house unconfirmed' end) as review_reason
from dube_catalog.listings l
join dube_catalog.brands b on b.id = l.brand_id
left join dube_catalog.originals o on o.id = l.original_id
where l.active and (l.original_id is null or o.identity_status = 'seller_reference');

revoke all on dube_catalog.original_dupes, dube_catalog.originals_with_dupes, dube_catalog.original_mapping_review
  from public, anon, authenticated, service_role;
grant select on dube_catalog.original_dupes, dube_catalog.originals_with_dupes to dube_catalog_reader;

create function dube_catalog.search_originals(
  p_query text default null,
  p_include_seller_references boolean default false,
  p_offset integer default 0,
  p_limit integer default 30
)
returns setof dube_catalog.originals_with_dupes
language sql
stable
security invoker
set search_path = ''
as $$
  select o.*
  from dube_catalog.originals_with_dupes o
  where (p_include_seller_references or o.identity_status <> 'seller_reference')
    and (nullif(btrim(p_query), '') is null or
      to_tsvector('pg_catalog.simple'::regconfig, concat_ws(' ', o.house, o.name, o.concentration))
        @@ plainto_tsquery('pg_catalog.simple'::regconfig, left(p_query, 160)))
  order by lower(o.name) collate "C", lower(o.house) collate "C", o.concentration collate "C", o.id
  offset greatest(coalesce(p_offset, 0), 0)
  limit least(greatest(coalesce(p_limit, 30), 1), 50);
$$;

revoke all on function dube_catalog.search_originals(text, boolean, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function dube_catalog.search_originals(text, boolean, integer, integer) to dube_catalog_reader;

-- Apply the same original profiles on every subsequent catalog refresh.
create or replace function dube_catalog.apply_import(p_snapshot_hash text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  expected jsonb;
  found_counts jsonb;
  existing jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('dube_catalog.apply_import'));
  select row_counts into existing from dube_catalog.import_runs where snapshot_hash = p_snapshot_hash;
  if found then
    delete from dube_catalog.import_staging where snapshot_hash = p_snapshot_hash;
    return existing;
  end if;

  select payload -> 'counts' into strict expected
  from dube_catalog.import_staging
  where snapshot_hash = p_snapshot_hash and ordinal = 0 and kind = 'manifest';
  select jsonb_object_agg(kind, n) into found_counts
  from (
    select kind, count(*) as n
    from dube_catalog.import_staging
    where snapshot_hash = p_snapshot_hash and ordinal > 0
    group by kind
  ) as totals;
  if expected is distinct from found_counts or coalesce((expected ->> 'listing')::integer, 0) < 1
      or found_counts ? 'original_link' then
    raise exception 'Incomplete Dube import batch';
  end if;

  insert into dube_catalog.import_runs (snapshot_hash, row_counts) values (p_snapshot_hash, found_counts);

  insert into dube_catalog.brands (id, name, website_url)
  select row_data.id, row_data.name, row_data.website_url
  from dube_catalog.import_staging s
  cross join lateral jsonb_populate_record(null::dube_catalog.brands, s.payload) row_data
  where s.snapshot_hash = p_snapshot_hash and s.kind = 'brand'
  on conflict (id) do update set name = excluded.name, website_url = excluded.website_url;

  perform dube_catalog.upsert_originals(p_snapshot_hash);

  -- Retire stale rows first so canonical URLs can migrate to a stable seller ID in the same transaction.
  update dube_catalog.listings l set active = false
  where l.active and not exists (
    select 1 from dube_catalog.import_staging s
    where s.snapshot_hash = p_snapshot_hash and s.kind = 'listing'
      and s.payload ->> 'brand_id' = l.brand_id and s.payload ->> 'source_key' = l.source_key
  );

  insert into dube_catalog.listings (
    brand_id, source_key, seller_product_id, name, format, original_id, target_label, target_version, mapping_kind,
    top_notes, heart_notes, base_notes, unranked_notes, product_url, image_url, vendor_rating, vendor_count,
    rating_method, rating_checked_at, source_checked_on, source_checked_at, evidence, snapshot_hash
  )
  select row_data.brand_id, row_data.source_key, row_data.seller_product_id, row_data.name, row_data.format,
    row_data.original_id, row_data.target_label, row_data.target_version, row_data.mapping_kind,
    row_data.top_notes, row_data.heart_notes, row_data.base_notes, row_data.unranked_notes,
    row_data.product_url, row_data.image_url, row_data.vendor_rating, row_data.vendor_count,
    row_data.rating_method, row_data.rating_checked_at, row_data.source_checked_on, row_data.source_checked_at,
    row_data.evidence, p_snapshot_hash
  from dube_catalog.import_staging s
  cross join lateral jsonb_populate_record(null::dube_catalog.listings, s.payload) row_data
  where s.snapshot_hash = p_snapshot_hash and s.kind = 'listing'
  order by s.ordinal
  on conflict (brand_id, source_key) do update set
    seller_product_id = excluded.seller_product_id, name = excluded.name, format = excluded.format,
    original_id = case when excluded.evidence ? 'original_resolution' or listings.target_label <> excluded.target_label
      then excluded.original_id else coalesce(listings.original_id, excluded.original_id) end,
    target_label = excluded.target_label,
    target_version = case when excluded.evidence ? 'original_resolution' or listings.target_label <> excluded.target_label
      then excluded.target_version else coalesce(listings.target_version, excluded.target_version) end,
    mapping_kind = excluded.mapping_kind, top_notes = excluded.top_notes, heart_notes = excluded.heart_notes,
    base_notes = excluded.base_notes, unranked_notes = excluded.unranked_notes, product_url = excluded.product_url,
    image_url = excluded.image_url, vendor_rating = excluded.vendor_rating, vendor_count = excluded.vendor_count,
    rating_method = excluded.rating_method, rating_checked_at = excluded.rating_checked_at,
    source_checked_on = excluded.source_checked_on, source_checked_at = excluded.source_checked_at,
    evidence = case when not (excluded.evidence ? 'original_resolution') and listings.target_label = excluded.target_label
        and listings.evidence ? 'original_resolution'
      then excluded.evidence || jsonb_build_object('original_resolution', listings.evidence -> 'original_resolution')
      else excluded.evidence end,
    snapshot_hash = excluded.snapshot_hash, active = true;

  insert into dube_catalog.source_records (snapshot_hash, kind, record_key, title, payload)
  select p_snapshot_hash, s.payload ->> 'kind', s.payload ->> 'record_key', s.payload ->> 'title', s.payload -> 'payload'
  from dube_catalog.import_staging s
  where s.snapshot_hash = p_snapshot_hash and s.kind = 'archive';

  delete from dube_catalog.import_staging where snapshot_hash = p_snapshot_hash;
  return found_counts;
end;
$$;

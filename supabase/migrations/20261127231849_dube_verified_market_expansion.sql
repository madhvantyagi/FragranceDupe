-- Keep a country's retail evidence separate from the brand's location.
alter table dube_catalog.listings
  add column market_country text check (market_country ~ '^[A-Z]{2}$'),
  add column market_source_url dube_catalog.https_url,
  add column seller_has_no_reviews boolean not null default false,
  add constraint dube_listing_no_reviews_without_rating
    check (not seller_has_no_reviews or vendor_rating is null),
  add constraint dube_listing_market_evidence
    check (num_nonnulls(market_country, market_source_url) in (0, 2));

create materialized view dube_site.dupe_markets as
select d.listing_id, l.market_country, l.seller_has_no_reviews
from dube_site.dupes d
join dube_catalog.listings l on l.id = d.listing_id
where l.market_country is not null;

create unique index dube_site_dupe_market_id on dube_site.dupe_markets (listing_id);
revoke all on dube_site.dupe_markets from public, anon, authenticated, service_role;
grant select on dube_site.dupe_markets to dube_site_reader;

alter table public.dube_web_dupes
  add column market_country text check (market_country ~ '^[A-Z]{2}$'),
  add column seller_has_no_reviews boolean not null default false;

create or replace function dube_site.publish_verified_catalog()
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  listing_count bigint;
begin
  perform pg_advisory_xact_lock(hashtext('dube_catalog.apply_import'));
  if exists (
    select 1 from dube_catalog.original_aliases a
    join dube_catalog.originals src on src.id = a.alias_id
    join dube_catalog.originals dst on dst.id = a.canonical_id
    left join dube_catalog.original_aliases chain on chain.alias_id = a.canonical_id
    where chain.alias_id is not null
      or a.alias_identity is distinct from jsonb_build_array(src.house, src.name, src.concentration)
      or a.canonical_identity is distinct from jsonb_build_array(dst.house, dst.name, dst.concentration)
      or (src.concentration is not null and dst.concentration is not null
        and lower(src.concentration) <> lower(dst.concentration))
      or (dst.concentration is not null and src.concentration is null and not a.edition_unspecified)
  ) then
    raise exception 'Reviewed original aliases require identity review';
  end if;
  select count(*) into listing_count from dube_catalog.website_dupes;
  if listing_count = 0 then
    raise exception 'There is no verified catalog to publish';
  end if;
  refresh materialized view concurrently dube_site.originals;
  refresh materialized view concurrently dube_site.dupes;
  refresh materialized view concurrently dube_site.dupe_markets;
  refresh materialized view concurrently dube_site.original_photos;
  refresh materialized view concurrently dube_site.original_aliases;
  if (select coalesce(sum(dupe_count), 0) from dube_site.originals) <> listing_count
      or (select count(*) from dube_site.dupes) <> listing_count then
    raise exception 'Published catalog counts disagree';
  end if;
  return listing_count;
end;
$$;

create or replace function dube_site.refresh_web_catalog()
returns void
language plpgsql security invoker
set search_path = ''
as $$
begin
  truncate public.dube_web_originals, public.dube_web_dupes, public.dube_web_aliases;
  insert into public.dube_web_originals
  select o.id, o.house, o.name, o.concentration, o.dupe_count, o.dupe_brand_count, o.name_key,
  o.searchable, photo.image_url, photo.image_source_url, (
    select coalesce(sum(cardinality(a.unspecified_listing_ids)), 0)
    from dube_site.original_aliases a where a.canonical_id = o.id
  ) as edition_unspecified_count
from dube_site.originals o left join dube_site.original_photos photo using (id);
  insert into public.dube_web_dupes
  select d.original_id, d.listing_id, d.dupe_brand, d.dupe_name, d.format, d.mapping_kind,
  d.top_notes, d.heart_notes, d.base_notes, d.unranked_notes, d.dupe_product_url, d.dupe_image_url,
  d.vendor_rating, d.vendor_count, d.rating_method, d.claim_url, d.identity_url,
  dube_site.note_keys(d.top_notes || d.heart_notes || d.base_notes || d.unranked_notes) as note_keys,
  exists (select 1 from dube_site.original_aliases a where a.canonical_id = d.original_id
    and d.listing_id = any(a.unspecified_listing_ids)) as original_edition_unspecified,
  market.market_country, coalesce(market.seller_has_no_reviews, false)
from dube_site.dupes d
left join dube_site.dupe_markets market using (listing_id);
  insert into public.dube_web_aliases
    select alias_id, canonical_id from dube_site.original_aliases;
end;
$$;

create or replace function public.dube_read_catalog(
  p_query text default '', p_offset integer default 0, p_original_id text default null,
  p_notes text[] default '{}'::text[]
)
returns jsonb
language plpgsql stable
security invoker
set search_path = ''
as $$
declare
  page_size constant integer := 24;
  items jsonb;
  original jsonb;
  label text;
  result_key text;
  requested_terms tsquery;
  requested_notes text[];
  claims jsonb := nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb;
begin
  -- PostgREST supplies verified claims through this setting. Deny calls without them.
  if coalesce(claims->>'sub', '') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or claims->>'role' is distinct from 'authenticated' then
    raise insufficient_privilege using message = 'A visitor session is required';
  end if;

  if p_offset is null or p_offset not between 0 and 10000
    or p_query is null or char_length(p_query) > 160
    or p_notes is null or cardinality(p_notes) > 3
    or exists (select 1 from unnest(p_notes) note where note is null
      or char_length(note) > 100 or public.dube_catalog_search_label(note) = '')
    or (cardinality(p_notes) > 0 and (p_original_id is not null or btrim(p_query) <> '')) then
    raise invalid_parameter_value using message = 'Invalid catalog query';
  end if;

  if cardinality(p_notes) > 0 then
    result_key := 'dupes';
    select array_agg(distinct public.dube_catalog_note_key(note))
    into requested_notes from unnest(p_notes) note;
    select coalesce(jsonb_agg(to_jsonb(m) order by m.vendor_count desc nulls last,
      m.dupe_name collate "C", m.listing_id), '[]'::jsonb)
    into items from (
      select d.listing_id, d.dupe_brand, d.dupe_name, d.dupe_image_url, d.dupe_product_url,
        o.id as original_id, o.house as original_house, o.name as original_name,
        d.top_notes, d.heart_notes, d.base_notes, d.unranked_notes, d.market_country, d.vendor_count
      from public.dube_web_dupes d
      join public.dube_web_originals o on o.id = d.original_id
      where d.note_keys @> requested_notes
      order by d.vendor_count desc nulls last, d.dupe_name collate "C", d.listing_id
      offset p_offset limit page_size + 1
    ) m;
    select coalesce(jsonb_agg(item - 'vendor_count' order by ordinal), '[]'::jsonb)
    into items from jsonb_array_elements(items) with ordinality x(item, ordinal);
  elsif p_original_id is null then
    result_key := 'originals';
    label := public.dube_catalog_search_label(p_query);
    if label ~ '^[[:alpha:]]$' then
      raise invalid_parameter_value using message = 'Catalog query is too short';
    end if;
    if label <> '' then
      select to_tsquery('pg_catalog.simple'::regconfig, string_agg(quote_literal(word) || ':*', ' & '))
      into requested_terms from (select unnest(string_to_array(label, ' ')) as word limit 12) terms;
    end if;
    select coalesce(jsonb_agg(to_jsonb(m) - 'name_match'
      order by m.name_match desc, m.dupe_count desc, m.name collate "C", m.house collate "C", m.id), '[]'::jsonb)
    into items from (
      select o.id, o.house, o.name, o.concentration, o.dupe_count, o.dupe_brand_count,
        o.name_key = label as name_match
      from public.dube_web_originals o
      where requested_terms is null or o.searchable @@ requested_terms
      order by name_match desc, o.dupe_count desc, o.name collate "C", o.house collate "C", o.id
      offset p_offset limit page_size + 1
    ) m;
  else
    result_key := 'dupes';
    if char_length(p_original_id) > 96 or p_original_id !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
      return null;
    end if;
    select jsonb_build_object('id', o.id, 'house', o.house, 'name', o.name, 'concentration', o.concentration,
      'dupe_count', o.dupe_count, 'dupe_brand_count', o.dupe_brand_count,
      'image_url', o.image_url, 'image_source_url', o.image_source_url,
      'edition_unspecified_count', o.edition_unspecified_count), (
        select coalesce(jsonb_agg(to_jsonb(d) order by (d.mapping_kind = 'brand') desc,
          d.vendor_count desc nulls last, d.dupe_name, d.listing_id), '[]'::jsonb)
        from (
          select d.listing_id, d.dupe_brand, d.dupe_name, d.format, d.mapping_kind,
            d.top_notes, d.heart_notes, d.base_notes, d.unranked_notes, d.dupe_product_url,
            d.dupe_image_url, d.vendor_rating, d.vendor_count, d.rating_method, d.claim_url,
            d.identity_url, d.original_edition_unspecified, d.market_country, d.seller_has_no_reviews
          from public.dube_web_dupes d
          where d.original_id = o.id
          order by (d.mapping_kind = 'brand') desc, d.vendor_count desc nulls last, d.dupe_name, d.listing_id
          offset p_offset limit page_size + 1
        ) d
      )
    into original, items
    from public.dube_web_originals o
    where o.id = coalesce((select canonical_id from public.dube_web_aliases where alias_id = p_original_id), p_original_id);
    if not found then return null; end if;
  end if;

  return jsonb_build_object(result_key, items - page_size,
    'nextOffset', case when jsonb_array_length(items) > page_size and p_offset + page_size <= 10000
      then p_offset + page_size end)
    || case when original is null then '{}'::jsonb else jsonb_build_object('original', original) end;
end;
$$;

-- Full feeds can be refreshed independently of reviewed append batches.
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
    select 1 from dube_catalog.import_runs r where r.snapshot_hash = l.snapshot_hash
      and r.row_counts->>'expansion' = 'true'
  ) and not exists (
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

create or replace function dube_catalog.apply_original_links(p_batch text, p_active_snapshot text)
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
      or links <> (select count(*) from dube_catalog.listings where active and snapshot_hash = p_active_snapshot)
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

create or replace function dube_catalog.apply_verification(p_batch_id text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  manifest jsonb;
  actual jsonb;
  snapshot text;
  matched bigint;
  distinct_matches bigint;
begin
  perform pg_advisory_xact_lock(hashtext('dube_catalog.apply_import'));
  select row_counts into actual
  from dube_catalog.verification_runs where batch_id = p_batch_id;
  if found then
    delete from dube_catalog.verification_stage where batch_id = p_batch_id;
    return actual;
  end if;

  select payload into strict manifest from dube_catalog.verification_stage
  where batch_id = p_batch_id and ordinal = 0 and kind = 'manifest';
  snapshot := manifest ->> 'catalog_snapshot';
  select jsonb_object_agg(kind, n) into actual from (
    select kind, count(*) as n
    from dube_catalog.verification_stage
    where batch_id = p_batch_id and ordinal > 0
    group by kind
  ) counts;
  if actual is distinct from manifest -> 'counts'
      or coalesce((actual ->> 'listing_audit')::integer, 0) = 0
      or coalesce((actual ->> 'original_audit')::integer, 0) = 0
      or actual - 'original_audit' - 'listing_audit' - 'new_original' <> '{}'::jsonb then
    raise exception 'Incomplete verification batch';
  end if;

  select count(*), count(distinct l.id) into matched, distinct_matches
  from dube_catalog.verification_stage s
  join dube_catalog.listings l on l.brand_id = s.payload ->> 'brand_id'
    and l.source_key = s.payload ->> 'source_key' and l.product_url = s.payload ->> 'product_url'
    and l.original_id is not distinct from (s.payload ->> 'prior_original_id')
  where s.batch_id = p_batch_id and s.kind = 'listing_audit' and l.active and l.snapshot_hash = snapshot;
  if matched <> distinct_matches or matched <> (actual ->> 'listing_audit')::bigint
      or matched <> (select count(*) from dube_catalog.listings where active and snapshot_hash = snapshot) then
    raise exception 'Verification batch does not match the active products, snapshot, and prior links';
  end if;

  insert into dube_catalog.verification_runs(batch_id, catalog_snapshot, row_counts)
  values (p_batch_id, snapshot, actual);

  insert into dube_catalog.original_audits(batch_id, original_id, verdict, evidence)
  select p_batch_id, payload ->> 'original_id', payload ->> 'verdict', payload -> 'evidence'
  from dube_catalog.verification_stage
  where batch_id = p_batch_id and kind = 'original_audit';

  -- Add an identity only for an audit recovery that cannot reuse an existing edition.
  insert into dube_catalog.originals(id, house, name, concentration, identity_status, identity_source_url)
  select o.id, o.house, o.name, o.concentration, o.identity_status, o.identity_source_url
  from dube_catalog.verification_stage s
  cross join lateral jsonb_populate_record(null::dube_catalog.originals, s.payload) o
  where s.batch_id = p_batch_id and s.kind = 'new_original';

  insert into dube_catalog.listing_audits (
    batch_id, listing_id, prior_original_id, resolved_original_id, verdict, identity_grade, claim_url, identity_url, evidence
  )
  select p_batch_id, l.id, a.prior_original_id, a.resolved_original_id, a.verdict, a.identity_grade,
    a.claim_url, a.identity_url, a.evidence || jsonb_build_object('prior_resolution', l.evidence -> 'original_resolution')
  from dube_catalog.verification_stage s
  join dube_catalog.listings l on l.brand_id = s.payload ->> 'brand_id' and l.source_key = s.payload ->> 'source_key'
  cross join lateral jsonb_populate_record(null::dube_catalog.listing_audits, s.payload) a
  where s.batch_id = p_batch_id and s.kind = 'listing_audit';

  if exists (
    select 1
    from dube_catalog.listing_audits a
    join dube_catalog.listings l on l.id = a.listing_id
    left join dube_catalog.originals o on o.id = a.resolved_original_id
    where a.batch_id = p_batch_id and (
      (a.resolved_original_id is not null and o.house is null)
      or (a.verdict = 'seller_claim_with_original_evidence' and l.mapping_kind <> 'brand')
      or (a.verdict = 'reported_comparison_with_original_evidence' and l.mapping_kind <> 'reported')
    )
  ) then
    raise exception 'A verified mapping has an unsupported original or mismatched attribution';
  end if;

  update dube_catalog.listings l
  set original_id = a.resolved_original_id,
    evidence = case when l.original_id is null
      then jsonb_set(l.evidence, '{original_resolution,review_reason}', 'null'::jsonb)
      else l.evidence end
  from dube_catalog.listing_audits a
  where a.batch_id = p_batch_id and a.listing_id = l.id
    and a.resolved_original_id is not null and l.original_id is distinct from a.resolved_original_id;

  delete from dube_catalog.verification_stage where batch_id = p_batch_id;
  return actual;
end;
$$;

create function dube_catalog.expansion_url_key(p_url text)
returns text
language sql immutable strict parallel safe
set search_path = ''
as $$
  select regexp_replace(regexp_replace(regexp_replace(lower(split_part(split_part(p_url, '#', 1), '?', 1)),
    '^https://(www[.])?', ''), '/collections/[^/]+/products/', '/products/'), '/+$', '');
$$;

-- Apply a fully checked append batch without replacing the current seller feeds.
create function dube_catalog.apply_expansion(p_snapshot text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  expected jsonb;
  actual jsonb;
  previous_dupes bigint;
  published_dupes bigint;
  restored_count bigint;
begin
  perform pg_advisory_xact_lock(hashtext('dube_catalog.apply_import'));

  select row_counts into actual from dube_catalog.import_runs where snapshot_hash = p_snapshot;
  if found then
    if actual->>'expansion' is distinct from 'true' then
      raise exception 'Snapshot is already used by a seller feed';
    end if;
    return actual;
  end if;

  select payload -> 'counts' into strict expected from dube_catalog.import_staging
  where snapshot_hash = p_snapshot and ordinal = 0 and kind = 'manifest';
  select jsonb_object_agg(kind, n) into actual from (
    select kind, count(*) as n from dube_catalog.import_staging
    where snapshot_hash = p_snapshot and ordinal > 0 group by kind
  ) totals;
  if actual is distinct from expected or coalesce((actual->>'listing')::integer, 0) < 1
    or actual - 'listing' - 'brand' - 'original' <> '{}'::jsonb then
    raise exception 'Incomplete expansion batch';
  end if;

  if exists (
    select 1 from dube_catalog.import_staging s
    cross join lateral jsonb_populate_record(null::dube_catalog.originals, s.payload) incoming
    join dube_catalog.originals existing on existing.id = incoming.id
      or (public.dube_catalog_search_label(existing.house) = public.dube_catalog_search_label(incoming.house)
        and public.dube_catalog_search_label(existing.name) = public.dube_catalog_search_label(incoming.name)
        and (existing.concentration is null or incoming.concentration is null
          or public.dube_catalog_search_label(existing.concentration)
             = public.dube_catalog_search_label(incoming.concentration)))
      or dube_catalog.expansion_url_key(incoming.identity_source_url) in (
        dube_catalog.expansion_url_key(existing.identity_source_url), dube_catalog.expansion_url_key(existing.product_url)
      )
    where s.snapshot_hash = p_snapshot and s.kind = 'original'
  ) then
    raise exception 'An expansion original collides with an existing identity';
  end if;
  if exists (
    select 1 from dube_catalog.import_staging s1
    join dube_catalog.import_staging s2 on s2.snapshot_hash = s1.snapshot_hash and s2.ordinal > s1.ordinal
    where s1.snapshot_hash = p_snapshot and s1.kind = 'original' and s2.kind = 'original'
      and (dube_catalog.expansion_url_key(s1.payload->>'identity_source_url')
          = dube_catalog.expansion_url_key(s2.payload->>'identity_source_url')
        or (public.dube_catalog_search_label(s1.payload->>'house') = public.dube_catalog_search_label(s2.payload->>'house')
          and public.dube_catalog_search_label(s1.payload->>'name') = public.dube_catalog_search_label(s2.payload->>'name')
          and (s1.payload->>'concentration' is null or s2.payload->>'concentration' is null
            or public.dube_catalog_search_label(s1.payload->>'concentration')
               = public.dube_catalog_search_label(s2.payload->>'concentration'))))
  ) then
    raise exception 'Expansion original identities are not unique';
  end if;

  insert into dube_catalog.brands (id, name, website_url)
  select b.id, b.name, b.website_url
  from dube_catalog.import_staging s
  cross join lateral jsonb_populate_record(null::dube_catalog.brands, s.payload) b
  where s.snapshot_hash = p_snapshot and s.kind = 'brand';
  insert into dube_catalog.originals (id, house, name, concentration, identity_status, identity_source_url)
  select o.id, o.house, o.name, o.concentration, o.identity_status, o.identity_source_url
  from dube_catalog.import_staging s
  cross join lateral jsonb_populate_record(null::dube_catalog.originals, s.payload) o
  where s.snapshot_hash = p_snapshot and s.kind = 'original';

  -- Check accepted identities against current data while holding the same lock as imports and relinking.
  if exists (
    select 1 from dube_catalog.import_staging s
    cross join lateral jsonb_populate_record(null::dube_catalog.listings, s.payload) l
    left join dube_catalog.originals o on o.id = l.original_id
    where s.snapshot_hash = p_snapshot and s.kind = 'listing' and (
      o.house is null
      or s.payload->'original_identity' is distinct from jsonb_build_array(o.house, o.name, o.concentration)
      or exists (select from dube_catalog.original_aliases a where a.alias_id = o.id)
      or num_nonnulls(l.image_url, l.market_country, l.market_source_url, s.payload->>'claim_url', s.payload->>'identity_url') <> 5
      or (coalesce(l.seller_has_no_reviews, false) and (
        l.vendor_rating is not null or nullif(l.evidence->>'review_evidence', '') is null
      ))
      or (not coalesce(l.seller_has_no_reviews, false) and num_nonnulls(l.vendor_rating, l.vendor_count,
        l.rating_method, l.rating_checked_at) <> 4)
      or dube_catalog.expansion_url_key(s.payload->>'identity_url') = dube_catalog.expansion_url_key(l.product_url)
      or exists (
        select from dube_catalog.listings existing
        where dube_catalog.expansion_url_key(existing.product_url) = dube_catalog.expansion_url_key(l.product_url)
          or (existing.brand_id = l.brand_id and (
            existing.source_key = l.source_key
            or existing.seller_product_id = l.seller_product_id
            or public.dube_catalog_search_label(existing.name) = public.dube_catalog_search_label(l.name)
          ))
      )
    )
  ) then
    raise exception 'An expansion listing has incomplete evidence, a changed original, or a duplicate product';
  end if;
  if exists (
    select 1 from dube_catalog.import_staging s
    where s.snapshot_hash = p_snapshot and s.kind = 'listing'
    group by dube_catalog.expansion_url_key(s.payload->>'product_url') having count(*) > 1
  ) or exists (
    select 1 from dube_catalog.import_staging s
    where s.snapshot_hash = p_snapshot and s.kind = 'listing'
    group by s.payload->>'brand_id', public.dube_catalog_search_label(s.payload->>'name') having count(*) > 1
  ) or exists (
    select 1 from dube_catalog.import_staging s
    where s.snapshot_hash = p_snapshot and s.kind = 'listing' and s.payload->>'seller_product_id' is not null
    group by s.payload->>'brand_id', s.payload->>'seller_product_id' having count(*) > 1
  ) then
    raise exception 'Expansion listing identities are not unique';
  end if;

  select count(*) into previous_dupes from dube_catalog.website_dupes;
  actual := actual || '{"expansion":true}'::jsonb;
  insert into dube_catalog.import_runs (snapshot_hash, row_counts) values (p_snapshot, actual);
  insert into dube_catalog.verification_runs (batch_id, catalog_snapshot, row_counts)
  values (p_snapshot, p_snapshot, actual);

  insert into dube_catalog.listings (
    brand_id, source_key, seller_product_id, name, format, original_id, target_label, target_version,
    mapping_kind, product_url, image_url, vendor_rating, vendor_count, rating_method, rating_checked_at,
    source_checked_on, source_checked_at, evidence, snapshot_hash, market_country, market_source_url, seller_has_no_reviews
  )
  select l.brand_id, l.source_key, l.seller_product_id, l.name, l.format, l.original_id, l.target_label, l.target_version,
    l.mapping_kind, l.product_url, l.image_url, l.vendor_rating, l.vendor_count, l.rating_method, l.rating_checked_at,
    l.source_checked_on, l.source_checked_at, l.evidence, p_snapshot, l.market_country, l.market_source_url, coalesce(l.seller_has_no_reviews, false)
  from dube_catalog.import_staging s
  cross join lateral jsonb_populate_record(null::dube_catalog.listings, s.payload) l
  where s.snapshot_hash = p_snapshot and s.kind = 'listing';

  insert into dube_catalog.original_audits (batch_id, original_id, verdict, evidence)
  select distinct on (l.original_id) p_snapshot, l.original_id, 'identity_confirmed',
    jsonb_build_object('url', s.payload->>'identity_url', 'identity', s.payload->'original_identity')
  from dube_catalog.listings l
  join dube_catalog.import_staging s on s.snapshot_hash = l.snapshot_hash and s.kind = 'listing'
    and s.payload->>'brand_id' = l.brand_id and s.payload->>'source_key' = l.source_key
  where l.snapshot_hash = p_snapshot
  order by l.original_id, s.ordinal;

  insert into dube_catalog.listing_audits (
    batch_id, listing_id, prior_original_id, resolved_original_id, verdict,
    identity_grade, claim_url, identity_url, evidence
  )
  select p_snapshot, l.id, l.original_id, l.original_id,
    case l.mapping_kind when 'brand' then 'seller_claim_with_original_evidence'
      else 'reported_comparison_with_original_evidence' end,
    s.payload->>'identity_grade', s.payload->>'claim_url', s.payload->>'identity_url', l.evidence
  from dube_catalog.listings l
  join dube_catalog.import_staging s on s.snapshot_hash = l.snapshot_hash and s.kind = 'listing'
    and s.payload->>'brand_id' = l.brand_id and s.payload->>'source_key' = l.source_key
  where l.snapshot_hash = p_snapshot;

  published_dupes := dube_site.publish_verified_catalog();
  perform dube_site.refresh_web_catalog();

  select count(*) into restored_count from public.dube_web_dupes d
  join dube_catalog.listings l on l.id = d.listing_id and l.snapshot_hash = p_snapshot
  where d.market_country = l.market_country and d.vendor_rating is not distinct from l.vendor_rating
    and d.vendor_count is not distinct from l.vendor_count and d.seller_has_no_reviews = l.seller_has_no_reviews
    and d.dupe_image_url = l.image_url
    and d.dupe_product_url = l.product_url;
  if published_dupes <> previous_dupes + (actual->>'listing')::bigint
    or restored_count <> (actual->>'listing')::bigint then
    raise exception 'Expansion publication disagrees with the verified batch';
  end if;

  delete from dube_catalog.import_staging where snapshot_hash = p_snapshot;
  return actual;
end;
$$;
revoke all on function dube_catalog.apply_expansion(text), dube_catalog.expansion_url_key(text)
  from public, anon, authenticated, service_role;

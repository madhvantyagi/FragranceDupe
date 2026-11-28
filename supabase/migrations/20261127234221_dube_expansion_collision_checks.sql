-- Compare seller product keys from materialized sets to avoid recomputing them for every candidate.
create or replace function dube_catalog.apply_expansion(p_snapshot text)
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
      or (replace(public.dube_catalog_search_label(existing.house), ' ', '') = replace(public.dube_catalog_search_label(incoming.house), ' ', '')
        and replace(public.dube_catalog_search_label(existing.name), ' ', '') = replace(public.dube_catalog_search_label(incoming.name), ' ', '')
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
    )
  ) then
    raise exception 'An expansion listing has incomplete evidence or a changed original';
  end if;
  if exists (
    with incoming as materialized (
      select s.payload->>'brand_id' as brand_id, s.payload->>'source_key' as source_key,
        s.payload->>'seller_product_id' as seller_product_id,
        replace(public.dube_catalog_search_label(s.payload->>'name'), ' ', '') as name_key,
        dube_catalog.expansion_url_key(s.payload->>'product_url') as product_key
      from dube_catalog.import_staging s
      where s.snapshot_hash = p_snapshot and s.kind = 'listing'
    ), existing_urls as materialized (
      select dube_catalog.expansion_url_key(product_url) as product_key from dube_catalog.listings
    ), existing_brand_products as materialized (
      select l.brand_id, l.source_key, l.seller_product_id,
        replace(public.dube_catalog_search_label(l.name), ' ', '') as name_key
      from dube_catalog.listings l where l.brand_id in (select brand_id from incoming)
    )
    select 1 from incoming i join existing_urls l using (product_key)
    union all
    select 1 from incoming i join existing_brand_products l using (brand_id, name_key)
    union all
    select 1 from incoming i join existing_brand_products l using (brand_id, source_key)
    union all
    select 1 from incoming i join existing_brand_products l using (brand_id, seller_product_id)
  ) then
    raise exception 'An expansion listing duplicates a seller product';
  end if;
  if exists (
    select 1 from dube_catalog.import_staging s
    where s.snapshot_hash = p_snapshot and s.kind = 'listing'
    group by dube_catalog.expansion_url_key(s.payload->>'product_url') having count(*) > 1
  ) or exists (
    select 1 from dube_catalog.import_staging s
    where s.snapshot_hash = p_snapshot and s.kind = 'listing'
    group by s.payload->>'brand_id', replace(public.dube_catalog_search_label(s.payload->>'name'), ' ', '') having count(*) > 1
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

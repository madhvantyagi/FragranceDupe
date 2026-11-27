-- Keep seller evidence and existing IDs intact. Resolve reviewed aliases only at publication.
create table dube_catalog.original_aliases (
  alias_id text primary key references dube_catalog.originals(id),
  canonical_id text not null references dube_catalog.originals(id),
  alias_identity jsonb not null,
  canonical_identity jsonb not null,
  edition_unspecified boolean not null,
  evidence_url dube_catalog.https_url not null,
  check (alias_id <> canonical_id)
);
alter table dube_catalog.original_aliases enable row level security;
revoke all on dube_catalog.original_aliases from public, anon, authenticated, service_role;
grant select on dube_catalog.original_aliases to dube_catalog_reader;
create policy dube_read_reviewed_original_aliases on dube_catalog.original_aliases
  for select to dube_catalog_reader using (true);

create or replace view dube_catalog.website_dupes with (security_invoker = true) as
select
  o.id as original_id, o.house as original_house, o.name as original_name, o.concentration as original_concentration,
  l.id as listing_id, b.id as dupe_brand_id, b.name as dupe_brand, l.name as dupe_name, l.format,
  l.mapping_kind, l.target_label as seller_target, l.target_version as seller_target_version,
  l.top_notes, l.heart_notes, l.base_notes, l.unranked_notes,
  l.product_url as dupe_product_url, l.image_url as dupe_image_url,
  l.vendor_rating, l.vendor_count, l.rating_method, l.rating_checked_at,
  a.identity_grade, a.claim_url, a.identity_url,
  reviewed.id as reviewed_original_id,
  coalesce(alias.edition_unspecified, false) and l.target_version is null as original_edition_unspecified
from dube_catalog.current_verification v
join dube_catalog.listing_audits a on a.batch_id = v.batch_id
join dube_catalog.listings l on l.id = a.listing_id and l.snapshot_hash = v.catalog_snapshot and l.active
join dube_catalog.originals reviewed on reviewed.id = a.resolved_original_id and reviewed.id = l.original_id
left join dube_catalog.original_aliases alias on alias.alias_id = reviewed.id
join dube_catalog.originals o on o.id = coalesce(alias.canonical_id, reviewed.id)
join dube_catalog.brands b on b.id = l.brand_id
where a.verdict in ('seller_claim_with_original_evidence', 'reported_comparison_with_original_evidence');

create materialized view dube_site.original_aliases as
select a.alias_id, a.canonical_id,
  coalesce(array_agg(d.listing_id order by d.listing_id)
    filter (where d.original_edition_unspecified), '{}'::bigint[]) as unspecified_listing_ids
from dube_catalog.original_aliases a
join dube_site.originals original on original.id = a.canonical_id
left join dube_catalog.website_dupes d on d.reviewed_original_id = a.alias_id
group by a.alias_id, a.canonical_id;

create unique index dube_site_original_alias_id on dube_site.original_aliases (alias_id);
create index dube_site_original_alias_canonical_id on dube_site.original_aliases (canonical_id);
revoke all on dube_site.original_aliases from public, anon, authenticated, service_role;
grant select on dube_site.original_aliases to dube_site_reader;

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
  refresh materialized view concurrently dube_site.original_photos;
  refresh materialized view concurrently dube_site.original_aliases;
  if (select coalesce(sum(dupe_count), 0) from dube_site.originals) <> listing_count
      or (select count(*) from dube_site.dupes) <> listing_count then
    raise exception 'Published catalog counts disagree';
  end if;
  return listing_count;
end;
$$;

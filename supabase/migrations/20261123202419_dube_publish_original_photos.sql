alter table dube_catalog.originals
  add column image_source_url dube_catalog.https_url,
  add constraint dube_original_photo_source_requires_image
    check (image_source_url is null or image_url is not null);

-- Keep the catalog login outside the source schema, as with other published views.
create materialized view dube_site.original_photos as
select original.id, original.image_url::text as image_url,
  original.image_source_url::text as image_source_url
from dube_site.originals published
join dube_catalog.originals original using (id)
where original.image_url is not null;

create unique index dube_site_original_photo_id on dube_site.original_photos (id);
revoke all on dube_site.original_photos from public, anon, authenticated, service_role;
grant select on dube_site.original_photos to dube_site_reader;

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
  select count(*) into listing_count from dube_catalog.website_dupes;
  if listing_count = 0 then
    raise exception 'There is no verified catalog to publish';
  end if;
  refresh materialized view concurrently dube_site.originals;
  refresh materialized view concurrently dube_site.dupes;
  refresh materialized view concurrently dube_site.original_photos;
  if (select coalesce(sum(dupe_count), 0) from dube_site.originals) <> listing_count
      or (select count(*) from dube_site.dupes) <> listing_count then
    raise exception 'Published catalog counts disagree';
  end if;
  return listing_count;
end;
$$;

-- Incoming snapshots often omit photos. Preserve an independently sourced photo
-- only when the live identity (including its edition) still matches.
create or replace function dube_catalog.upsert_originals(p_batch text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into dube_catalog.originals as current_original (
    id, house, name, concentration, family, gender, notes, description, product_url, image_url, accent,
    identity_status, identity_source_url, image_source_url
  )
  select row_data.id, row_data.house, row_data.name, row_data.concentration, row_data.family, row_data.gender,
    coalesce(row_data.notes, '{}'), row_data.description, row_data.product_url, row_data.image_url, row_data.accent,
    coalesce(row_data.identity_status, 'curated'), coalesce(row_data.identity_source_url, row_data.product_url),
    row_data.image_source_url
  from dube_catalog.import_staging s
  cross join lateral jsonb_populate_record(null::dube_catalog.originals, s.payload) row_data
  where s.snapshot_hash = p_batch and s.kind = 'original'
  on conflict (id) do update set
    house = excluded.house, name = excluded.name, concentration = excluded.concentration, family = excluded.family,
    gender = excluded.gender, notes = excluded.notes, description = excluded.description, product_url = excluded.product_url,
    image_url = case when excluded.image_url is null and current_original.image_source_url is not null
      and (current_original.house, current_original.name, current_original.concentration)
        is not distinct from (excluded.house, excluded.name, excluded.concentration)
      then current_original.image_url else excluded.image_url end,
    image_source_url = case when (excluded.image_url is null or excluded.image_url = current_original.image_url)
      and (current_original.house, current_original.name, current_original.concentration)
        is not distinct from (excluded.house, excluded.name, excluded.concentration)
      then coalesce(excluded.image_source_url, current_original.image_source_url) else excluded.image_source_url end,
    accent = excluded.accent, identity_status = excluded.identity_status, identity_source_url = excluded.identity_source_url;
$$;

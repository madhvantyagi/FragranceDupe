create schema dube_site;
revoke all on schema dube_site from public, anon, authenticated, service_role;
create role dube_site_reader nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant usage on schema dube_site to dube_site_reader;

create function dube_site.search_label(p_text text)
returns text
language sql immutable strict parallel safe
security invoker
set search_path = ''
as $$
  select trim(regexp_replace(
    regexp_replace(normalize(lower(p_text), NFKD), U&'[\0300-\036f]', '', 'g'),
    '[^[:alnum:]]+', ' ', 'g'
  ));
$$;

-- Keep the application login outside the ingestion and audit schemas.
create materialized view dube_site.originals as
select id, house, name, concentration, dupe_count, dupe_brand_count,
  dube_site.search_label(name) as name_key,
  to_tsvector('pg_catalog.simple'::regconfig,
    dube_site.search_label(concat_ws(' ', house, name, concentration))) as searchable
from dube_catalog.website_originals;

create materialized view dube_site.dupes as
select original_id, listing_id, dupe_brand, dupe_name, format, mapping_kind,
  top_notes, heart_notes, base_notes, unranked_notes, dupe_product_url, dupe_image_url,
  vendor_rating, vendor_count, rating_method, claim_url, identity_url
from dube_catalog.website_dupes;

create unique index dube_site_original_id on dube_site.originals (id);
create index dube_site_original_search on dube_site.originals using gin (searchable);
create unique index dube_site_dupe_id on dube_site.dupes (listing_id);
create index dube_site_dupes_by_original
  on dube_site.dupes (original_id, (mapping_kind = 'brand') desc, vendor_count desc nulls last, dupe_name, listing_id);

revoke all on dube_site.originals, dube_site.dupes from public, anon, authenticated, service_role;
grant select on dube_site.originals, dube_site.dupes to dube_site_reader;

create function dube_site.search_originals(
  p_query text default null, p_offset integer default 0, p_limit integer default 25
)
returns table (id text, house text, name text, concentration text, dupe_count bigint, dupe_brand_count bigint)
language sql stable
security invoker
set search_path = ''
as $$
  with input as (
    select dube_site.search_label(coalesce(left(p_query, 160), '')) as label
  ), terms as (
    select label, (
      select to_tsquery('pg_catalog.simple'::regconfig, string_agg(quote_literal(word) || ':*', ' & '))
      from (
        select word from regexp_split_to_table(label, ' ') word where word <> '' limit 12
      ) bounded
    ) as query
    from input
  )
  select o.id, o.house, o.name, o.concentration, o.dupe_count, o.dupe_brand_count
  from terms t
  join dube_site.originals o on t.query is null or o.searchable @@ t.query
  order by (o.name_key = t.label) desc, o.dupe_count desc, o.name collate "C", o.house collate "C", o.id
  offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  limit least(greatest(coalesce(p_limit, 25), 1), 50);
$$;

create function dube_site.list_dupes(p_original_id text, p_offset integer default 0, p_limit integer default 25)
returns setof dube_site.dupes
language sql stable
security invoker
set search_path = ''
as $$
  select d.*
  from dube_site.dupes d
  where d.original_id = p_original_id
  order by (d.mapping_kind = 'brand') desc, d.vendor_count desc nulls last, d.dupe_name, d.listing_id
  offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  limit least(greatest(coalesce(p_limit, 25), 1), 50);
$$;

revoke all on function dube_site.search_label(text), dube_site.search_originals(text, integer, integer),
  dube_site.list_dupes(text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function dube_site.search_label(text), dube_site.search_originals(text, integer, integer),
  dube_site.list_dupes(text, integer, integer) to dube_site_reader;

create function dube_site.publish_verified_catalog()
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
  if (select coalesce(sum(dupe_count), 0) from dube_site.originals) <> listing_count
      or (select count(*) from dube_site.dupes) <> listing_count then
    raise exception 'Published catalog counts disagree';
  end if;
  return listing_count;
end;
$$;
revoke all on function dube_site.publish_verified_catalog() from public, anon, authenticated, service_role;

-- Check the first publication as part of the schema migration.
do $$
begin
  if (select count(*) from dube_site.dupes) = 0 then
    raise exception 'There is no verified catalog to publish';
  end if;
end;
$$;

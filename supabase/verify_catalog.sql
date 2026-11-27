-- Run as the catalog's database administrator after importing the audited snapshot.
begin;

do $$
declare
  snapshot dube_catalog.import_runs%rowtype;
  anonymous_role text;
begin
  select * into strict snapshot from dube_catalog.import_runs order by imported_at desc limit 1;
  if (select count(*) from dube_catalog.listings where active) <> (snapshot.row_counts ->> 'listing')::integer
      or (select count(*) from dube_catalog.source_records where snapshot_hash = snapshot.snapshot_hash)
          <> (snapshot.row_counts ->> 'archive')::integer
      or (select count(*) from dube_catalog.source_records where snapshot_hash = snapshot.snapshot_hash and kind = 'source_listing')
          <> (snapshot.row_counts ->> 'listing')::integer then
    raise exception 'Imported row counts disagree with the snapshot';
  end if;
  if dube_catalog.apply_import(snapshot.snapshot_hash) <> snapshot.row_counts then
    raise exception 'Import retry returned a different result';
  end if;

  foreach anonymous_role in array array['anon', 'authenticated', 'service_role'] loop
    if has_schema_privilege(anonymous_role, 'dube_catalog', 'USAGE')
        or has_function_privilege(anonymous_role, 'dube_catalog.search_listings(text,text,text,text,bigint,integer)', 'EXECUTE')
        or has_function_privilege(anonymous_role, 'dube_catalog.search_originals(text,boolean,integer,integer)', 'EXECUTE')
        or has_table_privilege(anonymous_role, 'dube_catalog.original_dupes', 'SELECT') then
      raise exception 'Unexpected catalog API access for role %', anonymous_role;
    end if;
  end loop;
  if has_table_privilege('dube_catalog_reader', 'dube_catalog.source_records', 'SELECT')
      or has_table_privilege('dube_catalog_reader', 'dube_catalog.import_staging', 'SELECT')
      or has_table_privilege('dube_catalog_reader', 'dube_catalog.original_mapping_review', 'SELECT')
      or has_table_privilege('dube_catalog_reader', 'dube_catalog.listings', 'INSERT, UPDATE, DELETE')
      or has_column_privilege('dube_catalog_reader', 'dube_catalog.listings', 'evidence', 'SELECT')
      or has_function_privilege('dube_catalog_reader', 'dube_catalog.apply_import(text)', 'EXECUTE') then
    raise exception 'Website reader has access to a private or write operation';
  end if;

  if (select count(*) from dube_catalog.original_dupes)
      <> (select count(original_id) from dube_catalog.listings where active)
      or exists (select 1 from dube_catalog.listings
        where active and (not (evidence ? 'original_resolution')
          or (original_id is null) <> (evidence #>> '{original_resolution,review_reason}' is not null))) then
    raise exception 'Original mapping does not cover the expected listings';
  end if;

  insert into dube_catalog.import_staging values
    (repeat('0', 64), 0, 'manifest', '{"counts":{"brand":30,"listing":5662}}');
  begin
    perform dube_catalog.apply_import(repeat('0', 64));
    raise exception 'An incomplete import unexpectedly succeeded';
  exception when raise_exception then
    if sqlerrm <> 'Incomplete Dube import batch' then raise; end if;
  end;
  if exists (select 1 from dube_catalog.import_runs where snapshot_hash = repeat('0', 64)) then
    raise exception 'A failed import left an import-run record';
  end if;
end;
$$;

-- A retired listing should disappear from the low-privilege read path.
with retired as (
  update dube_catalog.listings
  set active = false
  where id = (select min(id) from dube_catalog.listings where active)
  returning id
)
select set_config('dube.verify_retired_id', id::text, true) from retired;
set local role dube_catalog_reader;

do $$
declare
  first_page bigint[];
  last_name text;
  last_id bigint;
begin
  if exists (select 1 from dube_catalog.listings where id = current_setting('dube.verify_retired_id')::bigint) then
    raise exception 'A retired listing is visible to the website reader';
  end if;
  if (select count(*) from dube_catalog.search_listings(p_limit => 5000)) <> 50 then
    raise exception 'Search does not enforce the maximum page size';
  end if;
  if not exists (select 1 from dube_catalog.search_listings(p_query => 'bergamot'))
      or not exists (select 1 from dube_catalog.search_listings(p_brand => 'dossier', p_original => 'aventus')) then
    raise exception 'The imported note search or combined filters did not return expected results';
  end if;
  if not exists (select 1 from dube_catalog.search_originals('Creed Aventus') where id = 'aventus' and dupe_brand_count > 1)
      or (select count(*) from dube_catalog.search_originals('Dior Sauvage')
          where id in ('sauvage', 'sauvage-parfum', 'sauvage-elixir')) <> 3
      or exists (select 1 from dube_catalog.search_originals() where identity_status = 'seller_reference')
      or exists (select 1 from dube_catalog.original_dupes where listing_id = current_setting('dube.verify_retired_id')::bigint) then
    raise exception 'Original search, edition grouping, or active-listing view returned unexpected results';
  end if;
  select array_agg(id order by sort_name collate "C", id) into first_page from dube_catalog.search_listings(p_limit => 8);
  select sort_name, id into last_name, last_id
  from dube_catalog.search_listings(p_limit => 8)
  order by sort_name collate "C" desc, id desc limit 1;
  if (select count(*) from dube_catalog.search_listings(p_after_name => last_name, p_after_id => last_id, p_limit => 8)) <> 8
      or exists (select 1 from dube_catalog.search_listings(p_after_name => last_name, p_after_id => last_id, p_limit => 8)
                 where id = any(first_page)) then
    raise exception 'The catalog pages overlap or the second page is incomplete';
  end if;
end;
$$;

reset role;
rollback;

select
  (select count(*) from dube_catalog.brands) as brands,
  (select count(*) from dube_catalog.originals_with_dupes) as original_groups,
  count(*) as audited_listings,
  count(original_id) as linked_listings,
  count(vendor_rating) as rated_listings
from dube_catalog.listings where active;

select kind, count(*) from dube_catalog.source_records
where snapshot_hash = (select snapshot_hash from dube_catalog.import_runs order by imported_at desc limit 1)
group by kind order by kind;

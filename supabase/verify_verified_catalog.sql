-- Run after applying the verification snapshot. All permission tests are read-only.
begin;

do $$
begin
  if (select count(*) from dube_catalog.listings where active) <> 5662
      or (select count(*) from dube_catalog.website_dupes) <> 2749 then
    raise exception 'The audited catalog did not preserve the active inventory and publish the supported mappings';
  end if;
  if exists (select 1 from dube_catalog.website_dupes where claim_url is null or identity_url is null) then
    raise exception 'A published mapping is missing one of its two evidence links';
  end if;
  if exists (select 1 from dube_catalog.website_dupes where dupe_name in ('No.98', 'No.98 — Roll-On', 'Dark Ritual')) then
    raise exception 'An edition-ambiguous match or own-collection item is visible';
  end if;
  if exists (
    select 1
    from unnest(array['anon', 'authenticated', 'service_role']) as r(name)
    where has_schema_privilege(r.name, 'dube_catalog', 'USAGE')
       or has_table_privilege(r.name, 'dube_catalog.website_dupes', 'SELECT')
       or has_function_privilege(r.name, 'dube_catalog.search_verified_originals(text,integer,integer)', 'EXECUTE')
  ) then
    raise exception 'An API role has direct access to private catalog results';
  end if;
  if has_table_privilege('dube_catalog_reader', 'dube_catalog.verification_stage', 'SELECT')
      or has_table_privilege('dube_catalog_reader', 'dube_catalog.original_audits', 'SELECT')
      or has_column_privilege('dube_catalog_reader', 'dube_catalog.listing_audits', 'evidence', 'SELECT')
      or has_function_privilege('dube_catalog_reader', 'dube_catalog.apply_verification(text)', 'EXECUTE') then
    raise exception 'The website role can access private audit data or writes';
  end if;
end;
$$;

set local role dube_catalog_reader;
do $$
declare
  original text;
begin
  if not exists (select 1 from dube_catalog.search_verified_originals('Cre ave') where id = 'aventus') then
    raise exception 'Prefix search failed to find Creed Aventus';
  end if;
  if not exists (select 1 from dube_catalog.search_verified_originals('dior sauvage elix') where id = 'sauvage-elixir') then
    raise exception 'The edition filter failed to find Sauvage Elixir';
  end if;
  if exists (
    select 1 from dube_catalog.list_verified_dupes('aventus')
    where seller_target ilike '%aventus cologne%' or seller_target ilike '%absolu aventus%'
  ) then
    raise exception 'An Aventus flanker was merged into the original';
  end if;
  select id into strict original from dube_catalog.search_verified_originals('abercrombie 8');
  if not exists (select 1 from dube_catalog.list_verified_dupes(original) where dupe_name = 'Subtly Obsessive') then
    raise exception 'The recovered Abercrombie & Fitch 8 link is missing';
  end if;
  if (select count(*) from dube_catalog.search_verified_originals(p_limit => 99999)) <> 50 then
    raise exception 'Search page size was not bounded';
  end if;
end;
$$;
reset role;

select count(*) as website_originals, sum(dupe_count) as website_dupes
from dube_catalog.website_originals;
rollback;

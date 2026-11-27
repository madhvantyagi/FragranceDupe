-- Private catalog with a scoped reader role for Dube's server.
create schema dube_catalog;
revoke all on schema dube_catalog from public, anon, authenticated, service_role;

create role dube_catalog_reader nologin nosuperuser nocreatedb nocreaterole nobypassrls;
grant usage on schema dube_catalog to dube_catalog_reader;

create domain dube_catalog.https_url as text
  check (value ~ '^https://[a-zA-Z0-9][a-zA-Z0-9.-]*([/?#]|$)' and value !~ '[[:space:][:cntrl:]]');

create table dube_catalog.import_runs (
  snapshot_hash text primary key check (snapshot_hash ~ '^[0-9a-f]{64}$'),
  imported_at timestamptz not null default now(),
  row_counts jsonb not null check (jsonb_typeof(row_counts) = 'object')
);

create table dube_catalog.brands (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (btrim(name) <> ''),
  website_url dube_catalog.https_url
);

create table dube_catalog.originals (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  house text not null check (btrim(house) <> ''),
  name text not null check (btrim(name) <> ''),
  concentration text not null,
  family text not null,
  gender text not null check (gender in ('Men', 'Women', 'Unisex')),
  notes text[] not null,
  description text not null,
  product_url dube_catalog.https_url not null,
  image_url dube_catalog.https_url not null,
  accent text not null check (accent ~ '^#[a-fA-F0-9]{6}$')
);

create table dube_catalog.listings (
  id bigint generated always as identity primary key,
  brand_id text not null references dube_catalog.brands(id),
  source_key text not null check (btrim(source_key) <> ''),
  seller_product_id text,
  name text not null check (btrim(name) <> ''),
  sort_name text collate "C" generated always as (lower(name)) stored,
  format text not null check (format in ('spray', 'oil', 'multiple')),
  original_id text references dube_catalog.originals(id),
  target_label text not null check (btrim(target_label) <> ''),
  target_version text,
  mapping_kind text not null check (mapping_kind in ('brand', 'reported')),
  top_notes text[] not null default '{}',
  heart_notes text[] not null default '{}',
  base_notes text[] not null default '{}',
  unranked_notes text[] not null default '{}',
  product_url dube_catalog.https_url not null,
  image_url dube_catalog.https_url,
  vendor_rating numeric(4,3) check (vendor_rating > 0 and vendor_rating <= 5),
  vendor_count integer check (vendor_count > 0),
  rating_method text check (rating_method ~ '^[a-z_]+:(rating_count|review_count)$'),
  rating_checked_at timestamptz,
  source_checked_on date not null,
  source_checked_at timestamptz,
  evidence jsonb not null check (jsonb_typeof(evidence) = 'object'),
  search_document tsvector not null,
  snapshot_hash text not null references dube_catalog.import_runs(snapshot_hash),
  active boolean not null default true,
  unique (brand_id, source_key),
  check (
    num_nonnulls(vendor_rating, vendor_count, rating_method, rating_checked_at) in (0, 4)
  )
);

-- Archival source records are available to database operators and preserve the exact input.
create table dube_catalog.source_records (
  snapshot_hash text not null references dube_catalog.import_runs(snapshot_hash),
  kind text not null check (kind in (
    'source_listing', 'review', 'frontend_listing', 'bottle_offer', 'brand_coverage',
    'brand_profile', 'audit_summary', 'scrape_summary', 'audit_link', 'audit_change', 'audit_row'
  )),
  record_key text not null,
  title text not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (snapshot_hash, kind, record_key)
);

create table dube_catalog.import_staging (
  snapshot_hash text not null check (snapshot_hash ~ '^[0-9a-f]{64}$'),
  ordinal integer not null check (ordinal >= 0),
  kind text not null check (kind in ('manifest', 'brand', 'original', 'listing', 'archive')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (snapshot_hash, ordinal)
);

create unique index dube_active_product_url on dube_catalog.listings (brand_id, product_url) where active;
create index dube_listing_order on dube_catalog.listings (sort_name, id) where active;
create index dube_listing_by_brand on dube_catalog.listings (brand_id, sort_name, id) where active;
create index dube_listing_by_original on dube_catalog.listings (original_id, sort_name, id) where active;
create index dube_listing_search on dube_catalog.listings using gin (search_document) where active;
create index dube_sources_by_kind on dube_catalog.source_records (kind, title);
create index dube_sources_search on dube_catalog.source_records using gin (
  to_tsvector('simple'::regconfig, title || ' ' || payload::text)
);

create function dube_catalog.update_search_document()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.search_document := to_tsvector('pg_catalog.simple'::regconfig,
    concat_ws(' ', new.name, new.target_label, new.target_version, replace(new.brand_id, '-', ' '),
      array_to_string(new.top_notes, ' '), array_to_string(new.heart_notes, ' '),
      array_to_string(new.base_notes, ' '), array_to_string(new.unranked_notes, ' ')));
  return new;
end;
$$;

create trigger dube_listing_search_document
before insert or update of name, target_label, target_version, brand_id, top_notes, heart_notes, base_notes, unranked_notes
on dube_catalog.listings
for each row execute function dube_catalog.update_search_document();

create function dube_catalog.apply_import(p_snapshot_hash text)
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
  if expected is distinct from found_counts or coalesce((expected ->> 'listing')::integer, 0) < 1 then
    raise exception 'Incomplete Dube import batch';
  end if;

  insert into dube_catalog.import_runs (snapshot_hash, row_counts) values (p_snapshot_hash, found_counts);

  insert into dube_catalog.brands (id, name, website_url)
  select row_data.id, row_data.name, row_data.website_url
  from dube_catalog.import_staging s
  cross join lateral jsonb_populate_record(null::dube_catalog.brands, s.payload) row_data
  where s.snapshot_hash = p_snapshot_hash and s.kind = 'brand'
  on conflict (id) do update set name = excluded.name, website_url = excluded.website_url;

  insert into dube_catalog.originals (id, house, name, concentration, family, gender, notes, description, product_url, image_url, accent)
  select row_data.id, row_data.house, row_data.name, row_data.concentration, row_data.family, row_data.gender,
    row_data.notes, row_data.description, row_data.product_url, row_data.image_url, row_data.accent
  from dube_catalog.import_staging s
  cross join lateral jsonb_populate_record(null::dube_catalog.originals, s.payload) row_data
  where s.snapshot_hash = p_snapshot_hash and s.kind = 'original'
  on conflict (id) do update set
    house = excluded.house, name = excluded.name, concentration = excluded.concentration, family = excluded.family,
    gender = excluded.gender, notes = excluded.notes, description = excluded.description,
    product_url = excluded.product_url, image_url = excluded.image_url, accent = excluded.accent;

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
    original_id = excluded.original_id, target_label = excluded.target_label, target_version = excluded.target_version,
    mapping_kind = excluded.mapping_kind, top_notes = excluded.top_notes, heart_notes = excluded.heart_notes,
    base_notes = excluded.base_notes, unranked_notes = excluded.unranked_notes, product_url = excluded.product_url,
    image_url = excluded.image_url, vendor_rating = excluded.vendor_rating, vendor_count = excluded.vendor_count,
    rating_method = excluded.rating_method, rating_checked_at = excluded.rating_checked_at,
    source_checked_on = excluded.source_checked_on, source_checked_at = excluded.source_checked_at,
    evidence = excluded.evidence, snapshot_hash = excluded.snapshot_hash, active = true;

  insert into dube_catalog.source_records (snapshot_hash, kind, record_key, title, payload)
  select p_snapshot_hash, s.payload ->> 'kind', s.payload ->> 'record_key', s.payload ->> 'title', s.payload -> 'payload'
  from dube_catalog.import_staging s
  where s.snapshot_hash = p_snapshot_hash and s.kind = 'archive';

  delete from dube_catalog.import_staging where snapshot_hash = p_snapshot_hash;
  return found_counts;
end;
$$;

create function dube_catalog.search_listings(
  p_query text default null, p_brand text default null, p_original text default null,
  p_after_name text default null, p_after_id bigint default null, p_limit integer default 24
)
returns table (
  id bigint, sort_name text, name text, brand_id text, company text, format text,
  original_id text, target_label text, target_version text, mapping_kind text,
  top_notes text[], heart_notes text[], base_notes text[], unranked_notes text[],
  product_url text, image_url text, vendor_rating numeric, vendor_count integer,
  vendor_count_type text, rating_checked_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.id, l.sort_name, l.name, l.brand_id, b.name, l.format, l.original_id,
    l.target_label, l.target_version, l.mapping_kind, l.top_notes, l.heart_notes, l.base_notes, l.unranked_notes,
    l.product_url::text, l.image_url::text, l.vendor_rating, l.vendor_count,
    nullif(split_part(l.rating_method, ':', 2), ''), l.rating_checked_at
  from dube_catalog.listings l
  join dube_catalog.brands b on b.id = l.brand_id
  where l.active
    and (p_brand is null or l.brand_id = p_brand)
    and (p_original is null or l.original_id = p_original)
    and (nullif(btrim(p_query), '') is null or
      l.search_document @@ plainto_tsquery('pg_catalog.simple'::regconfig, left(p_query, 160)))
    and (
      (p_after_name is null and p_after_id is null) or
      (l.sort_name, l.id) > (p_after_name collate "C", p_after_id)
    )
  order by l.sort_name, l.id
  limit greatest(1, least(coalesce(p_limit, 24), 50))
$$;

alter table dube_catalog.import_runs enable row level security;
alter table dube_catalog.brands enable row level security;
alter table dube_catalog.originals enable row level security;
alter table dube_catalog.listings enable row level security;
alter table dube_catalog.source_records enable row level security;
alter table dube_catalog.import_staging enable row level security;

revoke all on all tables in schema dube_catalog from public, anon, authenticated, service_role;
revoke all on all sequences in schema dube_catalog from public, anon, authenticated, service_role;
revoke all on all functions in schema dube_catalog from public, anon, authenticated, service_role;

create policy dube_reader_brands on dube_catalog.brands for select to dube_catalog_reader using (true);
create policy dube_reader_originals on dube_catalog.originals for select to dube_catalog_reader using (true);
create policy dube_reader_active_listings on dube_catalog.listings for select to dube_catalog_reader using (active);

grant select on dube_catalog.brands, dube_catalog.originals to dube_catalog_reader;
grant select (
  id, sort_name, name, brand_id, format, original_id, target_label, target_version, mapping_kind,
  top_notes, heart_notes, base_notes, unranked_notes, product_url, image_url,
  vendor_rating, vendor_count, rating_method, rating_checked_at, active, search_document
) on dube_catalog.listings to dube_catalog_reader;
grant execute on function dube_catalog.search_listings(text, text, text, text, bigint, integer) to dube_catalog_reader;

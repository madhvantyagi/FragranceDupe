create table dube_catalog.verification_runs (
  batch_id text primary key check (batch_id ~ '^[0-9a-f]{64}$'),
  catalog_snapshot text not null references dube_catalog.import_runs(snapshot_hash),
  row_counts jsonb not null,
  applied_at timestamptz not null default now()
);
create index dube_verification_by_snapshot
  on dube_catalog.verification_runs (catalog_snapshot, applied_at desc, batch_id desc);

create table dube_catalog.original_audits (
  batch_id text not null references dube_catalog.verification_runs(batch_id),
  original_id text not null references dube_catalog.originals(id),
  verdict text not null,
  evidence jsonb not null check (jsonb_typeof(evidence) = 'object'),
  primary key (batch_id, original_id)
);

create table dube_catalog.listing_audits (
  batch_id text not null references dube_catalog.verification_runs(batch_id),
  listing_id bigint not null references dube_catalog.listings(id),
  prior_original_id text references dube_catalog.originals(id),
  resolved_original_id text references dube_catalog.originals(id),
  verdict text not null check (verdict in (
    'seller_claim_with_original_evidence', 'reported_comparison_with_original_evidence',
    'original_family_found_edition_unresolved', 'original_needs_evidence',
    'claim_source_needs_recheck', 'claim_needs_evidence', 'conflicting_evidence'
  )),
  identity_grade text check (identity_grade in ('manufacturer', 'independent_reference', 'curated')),
  claim_url dube_catalog.https_url,
  identity_url dube_catalog.https_url,
  evidence jsonb not null check (jsonb_typeof(evidence) = 'object'),
  primary key (batch_id, listing_id),
  check (
    verdict not in ('seller_claim_with_original_evidence', 'reported_comparison_with_original_evidence')
    or num_nonnulls(resolved_original_id, identity_grade, claim_url, identity_url) = 4
  )
);
create index dube_verified_dupes_by_original
  on dube_catalog.listing_audits (batch_id, resolved_original_id, listing_id)
  where verdict in ('seller_claim_with_original_evidence', 'reported_comparison_with_original_evidence');
create index dube_audit_original_fk on dube_catalog.original_audits (original_id);
create index dube_audit_listing_fk on dube_catalog.listing_audits (listing_id);
create index dube_audit_prior_original_fk on dube_catalog.listing_audits (prior_original_id);
create index dube_audit_resolved_original_fk on dube_catalog.listing_audits (resolved_original_id);

create table dube_catalog.verification_stage (
  batch_id text not null check (batch_id ~ '^[0-9a-f]{64}$'),
  ordinal integer not null check (ordinal >= 0),
  kind text not null check (kind in ('manifest', 'original_audit', 'listing_audit', 'new_original')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (batch_id, ordinal)
);

alter table dube_catalog.verification_runs enable row level security;
alter table dube_catalog.original_audits enable row level security;
alter table dube_catalog.listing_audits enable row level security;
alter table dube_catalog.verification_stage enable row level security;

revoke all on dube_catalog.verification_runs, dube_catalog.original_audits,
  dube_catalog.listing_audits, dube_catalog.verification_stage from public, anon, authenticated, service_role;

create policy dube_read_verification_runs on dube_catalog.verification_runs
  for select to dube_catalog_reader using (true);
create policy dube_read_supported_audits on dube_catalog.listing_audits
  for select to dube_catalog_reader using (
    verdict in ('seller_claim_with_original_evidence', 'reported_comparison_with_original_evidence')
  );
grant select (batch_id, catalog_snapshot, applied_at) on dube_catalog.verification_runs to dube_catalog_reader;
grant select (batch_id, listing_id, resolved_original_id, verdict, identity_grade, claim_url, identity_url)
  on dube_catalog.listing_audits to dube_catalog_reader;
grant select (snapshot_hash) on dube_catalog.listings to dube_catalog_reader;

create function dube_catalog.apply_verification(p_batch_id text)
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
      or matched <> (select count(*) from dube_catalog.listings where active) then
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
revoke all on function dube_catalog.apply_verification(text) from public, anon, authenticated, service_role;

create view dube_catalog.current_verification with (security_invoker = true) as
select distinct on (catalog_snapshot) batch_id, catalog_snapshot, applied_at
from dube_catalog.verification_runs
order by catalog_snapshot, applied_at desc, batch_id desc;

create view dube_catalog.website_dupes with (security_invoker = true) as
select
  o.id as original_id, o.house as original_house, o.name as original_name, o.concentration as original_concentration,
  l.id as listing_id, b.id as dupe_brand_id, b.name as dupe_brand, l.name as dupe_name, l.format,
  l.mapping_kind, l.target_label as seller_target, l.target_version as seller_target_version,
  l.top_notes, l.heart_notes, l.base_notes, l.unranked_notes,
  l.product_url as dupe_product_url, l.image_url as dupe_image_url,
  l.vendor_rating, l.vendor_count, l.rating_method, l.rating_checked_at,
  a.identity_grade, a.claim_url, a.identity_url
from dube_catalog.current_verification v
join dube_catalog.listing_audits a on a.batch_id = v.batch_id
join dube_catalog.listings l on l.id = a.listing_id and l.snapshot_hash = v.catalog_snapshot and l.active
join dube_catalog.originals o on o.id = a.resolved_original_id and o.id = l.original_id
join dube_catalog.brands b on b.id = l.brand_id
where a.verdict in ('seller_claim_with_original_evidence', 'reported_comparison_with_original_evidence');

create view dube_catalog.website_originals with (security_invoker = true) as
select
  o.id, o.house, o.name, o.concentration, o.family, o.gender, o.notes, o.description,
  o.product_url, o.image_url, o.accent,
  count(*) as dupe_count, count(distinct d.dupe_brand_id) as dupe_brand_count,
  count(*) filter (where d.mapping_kind = 'brand') as seller_inspiration_count,
  count(*) filter (where d.mapping_kind = 'reported') as reported_comparison_count
from dube_catalog.website_dupes d
join dube_catalog.originals o on o.id = d.original_id
group by o.id;

create view dube_catalog.verification_review with (security_invoker = true) as
select l.id as listing_id, l.brand_id, l.name, l.target_label, l.original_id, l.product_url,
  a.verdict, a.prior_original_id, a.resolved_original_id, a.claim_url, a.identity_url, a.evidence
from dube_catalog.listings l
left join dube_catalog.current_verification v on v.catalog_snapshot = l.snapshot_hash
left join dube_catalog.listing_audits a on a.batch_id = v.batch_id and a.listing_id = l.id
where l.active and (a.verdict is null or
  a.verdict not in ('seller_claim_with_original_evidence', 'reported_comparison_with_original_evidence'));

revoke all on dube_catalog.current_verification, dube_catalog.website_dupes,
  dube_catalog.website_originals, dube_catalog.verification_review from public, anon, authenticated, service_role;
grant select on dube_catalog.current_verification, dube_catalog.website_dupes, dube_catalog.website_originals to dube_catalog_reader;

create function dube_catalog.normalize_search_text(p_text text)
returns text
language sql
immutable strict parallel safe
security invoker
set search_path = ''
as $$
  select trim(regexp_replace(
    regexp_replace(normalize(lower(p_text), NFKD), U&'[\0300-\036f]', '', 'g'),
    '[^[:alnum:]]+', ' ', 'g'
  ));
$$;

create index dube_original_search_document
on dube_catalog.originals using gin (
  to_tsvector('pg_catalog.simple'::regconfig,
    dube_catalog.normalize_search_text(coalesce(house, '') || ' ' || name || ' ' || coalesce(concentration, '')))
);

create function dube_catalog.search_verified_originals(
  p_query text default null, p_offset integer default 0, p_limit integer default 25
)
returns setof dube_catalog.website_originals
language sql stable
security invoker
set search_path = ''
as $$
  with q as (
    select dube_catalog.normalize_search_text(coalesce(left(p_query, 160), '')) as label
  ), terms as (
    select label, (
      select to_tsquery('pg_catalog.simple'::regconfig, string_agg(quote_literal(token) || ':*', ' & '))
      from (select token from regexp_split_to_table(label, ' ') as token where token <> '' limit 12) words
    ) as query
    from q
  )
  select w.*
  from terms t
  join dube_catalog.originals o on t.query is null or to_tsvector('pg_catalog.simple'::regconfig,
    dube_catalog.normalize_search_text(coalesce(o.house, '') || ' ' || o.name || ' ' || coalesce(o.concentration, ''))) @@ t.query
  join dube_catalog.website_originals w on w.id = o.id
  order by (dube_catalog.normalize_search_text(w.name) = t.label) desc,
    w.dupe_count desc, w.name collate "C", w.house collate "C", w.id
  offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  limit least(greatest(coalesce(p_limit, 25), 1), 50);
$$;

create function dube_catalog.list_verified_dupes(
  p_original_id text, p_brand_id text default null, p_offset integer default 0, p_limit integer default 25
)
returns setof dube_catalog.website_dupes
language sql stable
security invoker
set search_path = ''
as $$
  select d.*
  from dube_catalog.website_dupes d
  where d.original_id = p_original_id and (p_brand_id is null or d.dupe_brand_id = p_brand_id)
  order by (d.mapping_kind = 'brand') desc, d.vendor_count desc nulls last, d.dupe_name collate "C", d.listing_id
  offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  limit least(greatest(coalesce(p_limit, 25), 1), 50);
$$;

revoke all on function dube_catalog.normalize_search_text(text),
  dube_catalog.search_verified_originals(text, integer, integer),
  dube_catalog.list_verified_dupes(text, text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function dube_catalog.normalize_search_text(text),
  dube_catalog.search_verified_originals(text, integer, integer),
  dube_catalog.list_verified_dupes(text, text, integer, integer) to dube_catalog_reader;

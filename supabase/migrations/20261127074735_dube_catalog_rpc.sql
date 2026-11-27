-- Expose only published catalog projections. The source, account, and analytics schemas
-- receive no new grants. Catalog queries execute as the signed-in caller under RLS.
create table public.dube_web_originals as
select o.id, o.house, o.name, o.concentration, o.dupe_count, o.dupe_brand_count, o.name_key,
  o.searchable, photo.image_url, photo.image_source_url, (
    select coalesce(sum(cardinality(a.unspecified_listing_ids)), 0)
    from dube_site.original_aliases a where a.canonical_id = o.id
  ) as edition_unspecified_count
from dube_site.originals o left join dube_site.original_photos photo using (id)
with no data;

create table public.dube_web_dupes as
select d.original_id, d.listing_id, d.dupe_brand, d.dupe_name, d.format, d.mapping_kind,
  d.top_notes, d.heart_notes, d.base_notes, d.unranked_notes, d.dupe_product_url, d.dupe_image_url,
  d.vendor_rating, d.vendor_count, d.rating_method, d.claim_url, d.identity_url,
  dube_site.note_keys(d.top_notes || d.heart_notes || d.base_notes || d.unranked_notes) as note_keys,
  exists (select 1 from dube_site.original_aliases a where a.canonical_id = d.original_id
    and d.listing_id = any(a.unspecified_listing_ids)) as original_edition_unspecified
from dube_site.dupes d
with no data;

create table public.dube_web_aliases as select alias_id, canonical_id from dube_site.original_aliases with no data;

alter table public.dube_web_originals add primary key (id);
alter table public.dube_web_dupes add primary key (listing_id);
alter table public.dube_web_aliases add primary key (alias_id);
create index dube_web_original_label on public.dube_web_originals using gin (searchable);
create index dube_web_listing_notes on public.dube_web_dupes using gin (note_keys);
create index dube_web_listing_original on public.dube_web_dupes (original_id);

create function public.dube_catalog_search_label(p_text text)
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

create function public.dube_catalog_note_key(p_note text)
returns text
language sql immutable strict parallel safe
security invoker
set search_path = ''
as $$
  select case public.dube_catalog_search_label(p_note)
      when public.dube_catalog_search_label('agarwood (oud)') then public.dube_catalog_search_label('agarwood')
      when public.dube_catalog_search_label('ambrette (musk mallow)') then public.dube_catalog_search_label('ambrette')
      when public.dube_catalog_search_label('blackcurrant') then public.dube_catalog_search_label('black currant')
      when public.dube_catalog_search_label('blackcurrants') then public.dube_catalog_search_label('black currant')
      when public.dube_catalog_search_label('cassis') then public.dube_catalog_search_label('black currant')
      when public.dube_catalog_search_label('cedar wood') then public.dube_catalog_search_label('cedar')
      when public.dube_catalog_search_label('cedarwood') then public.dube_catalog_search_label('cedar')
      when public.dube_catalog_search_label('cloves') then public.dube_catalog_search_label('clove')
      when public.dube_catalog_search_label('cocoa') then public.dube_catalog_search_label('cacao')
      when public.dube_catalog_search_label('guaiac') then public.dube_catalog_search_label('guaiac wood')
      when public.dube_catalog_search_label('guaiacwood') then public.dube_catalog_search_label('guaiac wood')
      when public.dube_catalog_search_label('hawthorn flower') then public.dube_catalog_search_label('hawthorn')
      when public.dube_catalog_search_label('jasmin') then public.dube_catalog_search_label('jasmine')
      when public.dube_catalog_search_label('juniper berry') then public.dube_catalog_search_label('juniper berries')
      when public.dube_catalog_search_label('lily-of-the-valley') then public.dube_catalog_search_label('lily of the valley')
      when public.dube_catalog_search_label('lychee') then public.dube_catalog_search_label('litchi')
      when public.dube_catalog_search_label('mandarin') then public.dube_catalog_search_label('mandarin orange')
      when public.dube_catalog_search_label('matcha tea') then public.dube_catalog_search_label('matcha')
      when public.dube_catalog_search_label('muguet') then public.dube_catalog_search_label('lily of the valley')
      when public.dube_catalog_search_label('myrhh') then public.dube_catalog_search_label('myrrh')
      when public.dube_catalog_search_label('nagarmotha') then public.dube_catalog_search_label('cypriol')
      when public.dube_catalog_search_label('nagarmotha oil') then public.dube_catalog_search_label('cypriol')
      when public.dube_catalog_search_label('oak moss') then public.dube_catalog_search_label('oakmoss')
      when public.dube_catalog_search_label('olibanum') then public.dube_catalog_search_label('frankincense')
      when public.dube_catalog_search_label('orange flower') then public.dube_catalog_search_label('orange blossom')
      when public.dube_catalog_search_label('orris') then public.dube_catalog_search_label('orris root')
      when public.dube_catalog_search_label('osmanthus flower') then public.dube_catalog_search_label('osmanthus')
      when public.dube_catalog_search_label('oud') then public.dube_catalog_search_label('agarwood')
      when public.dube_catalog_search_label('oud wood') then public.dube_catalog_search_label('agarwood')
      when public.dube_catalog_search_label('passionfruit') then public.dube_catalog_search_label('passion fruit')
      when public.dube_catalog_search_label('pink peppercorn') then public.dube_catalog_search_label('pink pepper')
      when public.dube_catalog_search_label('redcurrant') then public.dube_catalog_search_label('red currant')
      when public.dube_catalog_search_label('sweet orange') then public.dube_catalog_search_label('orange')
      when public.dube_catalog_search_label('tonka') then public.dube_catalog_search_label('tonka bean')
      when public.dube_catalog_search_label('tonka beans') then public.dube_catalog_search_label('tonka bean')
      when public.dube_catalog_search_label('vanilla bean') then public.dube_catalog_search_label('vanilla')
      when public.dube_catalog_search_label('vanilla beans') then public.dube_catalog_search_label('vanilla')
      when public.dube_catalog_search_label('vanilla pod') then public.dube_catalog_search_label('vanilla')
      when public.dube_catalog_search_label('vanille') then public.dube_catalog_search_label('vanilla')
      when public.dube_catalog_search_label('vetyver') then public.dube_catalog_search_label('vetiver')
      when public.dube_catalog_search_label('violet leaves') then public.dube_catalog_search_label('violet leaf')
      when public.dube_catalog_search_label('virginian cedar') then public.dube_catalog_search_label('virginia cedar')
      when public.dube_catalog_search_label('ylang ylang') then public.dube_catalog_search_label('ylang-ylang')
      else public.dube_catalog_search_label(p_note)
    end;
$$;

create function public.dube_read_catalog(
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
    or claims->>'role' is distinct from 'authenticated'
    or coalesce(claims->>'is_anonymous', 'false') <> 'false' then
    raise insufficient_privilege using message = 'A signed-in member is required';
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
        d.top_notes, d.heart_notes, d.base_notes, d.unranked_notes, d.vendor_count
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
            d.identity_url, d.original_edition_unspecified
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

revoke all on function public.dube_read_catalog(text, integer, text, text[]) from public, anon, authenticated, service_role;

revoke all on function public.dube_catalog_search_label(text), public.dube_catalog_note_key(text) from public, anon, authenticated, service_role;
grant execute on function public.dube_catalog_search_label(text), public.dube_catalog_note_key(text),
  public.dube_read_catalog(text, integer, text, text[]) to authenticated;
alter table public.dube_web_originals enable row level security;
revoke all on public.dube_web_originals from public, anon, authenticated, service_role;
grant select on public.dube_web_originals to authenticated;
create policy dube_read_published on public.dube_web_originals for select to authenticated
  using ((select auth.uid()) is not null and coalesce((select auth.jwt())->>'is_anonymous', 'false') = 'false');
alter table public.dube_web_dupes enable row level security;
revoke all on public.dube_web_dupes from public, anon, authenticated, service_role;
grant select on public.dube_web_dupes to authenticated;
create policy dube_read_published on public.dube_web_dupes for select to authenticated
  using ((select auth.uid()) is not null and coalesce((select auth.jwt())->>'is_anonymous', 'false') = 'false');
alter table public.dube_web_aliases enable row level security;
revoke all on public.dube_web_aliases from public, anon, authenticated, service_role;
grant select on public.dube_web_aliases to authenticated;
create policy dube_read_published on public.dube_web_aliases for select to authenticated
  using ((select auth.uid()) is not null and coalesce((select auth.jwt())->>'is_anonymous', 'false') = 'false');

-- Refresh the browser projections atomically after publishing a verified catalog revision.
create function dube_site.refresh_web_catalog()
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
    and d.listing_id = any(a.unspecified_listing_ids)) as original_edition_unspecified
from dube_site.dupes d;
  insert into public.dube_web_aliases
    select alias_id, canonical_id from dube_site.original_aliases;
end;
$$;
revoke all on function dube_site.refresh_web_catalog() from public, anon, authenticated, service_role;
select dube_site.refresh_web_catalog();

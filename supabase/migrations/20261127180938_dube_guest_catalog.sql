-- Accept Supabase guest sessions on the existing read-only catalog surfaces.
-- A signed session is still required. Account policies and grants are unchanged.
alter policy dube_read_published on public.dube_web_originals
  using ((select auth.uid()) is not null);
alter policy dube_read_published on public.dube_web_dupes
  using ((select auth.uid()) is not null);
alter policy dube_read_published on public.dube_web_aliases
  using ((select auth.uid()) is not null);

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

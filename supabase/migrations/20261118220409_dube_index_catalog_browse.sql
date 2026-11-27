-- Let a blank search read the first page directly in popularity order.
create index dube_site_original_browse
  on dube_site.originals (dupe_count desc, name collate "C", house collate "C", id);

create or replace function dube_site.search_originals(
  p_query text default null, p_offset integer default 0, p_limit integer default 25
)
returns table (id text, house text, name text, concentration text, dupe_count bigint, dupe_brand_count bigint)
language plpgsql stable
security invoker
set search_path = ''
as $$
declare
  label text := dube_site.search_label(coalesce(left(p_query, 160), ''));
  requested_terms tsquery;
  page_offset integer := least(greatest(coalesce(p_offset, 0), 0), 10000);
  page_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
begin
  if label = '' then
    return query
      select o.id, o.house, o.name, o.concentration, o.dupe_count, o.dupe_brand_count
      from dube_site.originals o
      order by o.dupe_count desc, o.name collate "C", o.house collate "C", o.id
      offset page_offset limit page_limit;
    return;
  end if;

  select to_tsquery('pg_catalog.simple'::regconfig, string_agg(quote_literal(token) || ':*', ' & '))
  into requested_terms
  from (select word as token from regexp_split_to_table(label, ' ') word limit 12) bounded;

  return query
    select o.id, o.house, o.name, o.concentration, o.dupe_count, o.dupe_brand_count
    from dube_site.originals o
    where o.searchable @@ requested_terms
    order by (o.name_key = label) desc, o.dupe_count desc, o.name collate "C", o.house collate "C", o.id
    offset page_offset limit page_limit;
end;
$$;

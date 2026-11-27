-- Review these pairs before publishing a catalog refresh. Repeated names and
-- shared sources are leads. Collections and seller feeds are not edition proof.
with published as (
  select s.id, s.house, s.name, s.concentration, s.dupe_count,
    replace(dube_site.search_label(s.house), ' ', '') as house_key,
    replace(dube_site.search_label(s.name), ' ', '') as name_key,
    o.product_url, o.identity_source_url, o.image_source_url
  from dube_site.originals s
  join dube_catalog.originals o using (id)
), urls as (
  select distinct p.id, trim(trailing '/' from regexp_replace(
    regexp_replace(lower(u.url), '^https://(www\.)?', ''), '[?#].*$', ''
  )) as key
  from published p
  cross join lateral (values (p.product_url::text), (p.identity_source_url::text),
    (p.image_source_url::text)) u(url)
  where u.url is not null
    and u.url !~* '/products\.json|/pages/|[?&]format=json|/landing[_-]|/collections/'
), matches as (
  select a.id as original_a, b.id as original_b, 'Same normalized house and name' as signal
  from published a
  join published b on a.house_key = b.house_key and a.name_key = b.name_key and a.id < b.id
  union all
  select a.id, b.id, 'Shared source: ' || a.key
  from urls a
  join urls b on a.key = b.key and a.id < b.id
)
select a.id as original_a, a.house as house_a, a.name as name_a, a.concentration as edition_a, a.dupe_count as listings_a,
  b.id as original_b, b.house as house_b, b.name as name_b, b.concentration as edition_b, b.dupe_count as listings_b,
  string_agg(distinct m.signal, ' | ' order by m.signal) as review_signals
from matches m
join published a on a.id = m.original_a
join published b on b.id = m.original_b
group by a.id, a.house, a.name, a.concentration, a.dupe_count, b.id, b.house, b.name, b.concentration, b.dupe_count
order by a.dupe_count + b.dupe_count desc, a.house, a.name, a.id, b.id;

-- Index canonical note labels for exact matches within a single published dupe.
-- Synonyms follow scripts/fragrance_catalog/note-image-topics.json.
create function dube_site.note_key(p_note text)
returns text
language sql immutable strict parallel safe
security invoker
set search_path = ''
as $$
  select case dube_site.search_label(p_note)
      when dube_site.search_label('agarwood (oud)') then dube_site.search_label('agarwood')
      when dube_site.search_label('ambrette (musk mallow)') then dube_site.search_label('ambrette')
      when dube_site.search_label('blackcurrant') then dube_site.search_label('black currant')
      when dube_site.search_label('blackcurrants') then dube_site.search_label('black currant')
      when dube_site.search_label('cassis') then dube_site.search_label('black currant')
      when dube_site.search_label('cedar wood') then dube_site.search_label('cedar')
      when dube_site.search_label('cedarwood') then dube_site.search_label('cedar')
      when dube_site.search_label('cloves') then dube_site.search_label('clove')
      when dube_site.search_label('cocoa') then dube_site.search_label('cacao')
      when dube_site.search_label('guaiac') then dube_site.search_label('guaiac wood')
      when dube_site.search_label('guaiacwood') then dube_site.search_label('guaiac wood')
      when dube_site.search_label('hawthorn flower') then dube_site.search_label('hawthorn')
      when dube_site.search_label('jasmin') then dube_site.search_label('jasmine')
      when dube_site.search_label('juniper berry') then dube_site.search_label('juniper berries')
      when dube_site.search_label('lily-of-the-valley') then dube_site.search_label('lily of the valley')
      when dube_site.search_label('lychee') then dube_site.search_label('litchi')
      when dube_site.search_label('mandarin') then dube_site.search_label('mandarin orange')
      when dube_site.search_label('matcha tea') then dube_site.search_label('matcha')
      when dube_site.search_label('muguet') then dube_site.search_label('lily of the valley')
      when dube_site.search_label('myrhh') then dube_site.search_label('myrrh')
      when dube_site.search_label('nagarmotha') then dube_site.search_label('cypriol')
      when dube_site.search_label('nagarmotha oil') then dube_site.search_label('cypriol')
      when dube_site.search_label('oak moss') then dube_site.search_label('oakmoss')
      when dube_site.search_label('olibanum') then dube_site.search_label('frankincense')
      when dube_site.search_label('orange flower') then dube_site.search_label('orange blossom')
      when dube_site.search_label('orris') then dube_site.search_label('orris root')
      when dube_site.search_label('osmanthus flower') then dube_site.search_label('osmanthus')
      when dube_site.search_label('oud') then dube_site.search_label('agarwood')
      when dube_site.search_label('oud wood') then dube_site.search_label('agarwood')
      when dube_site.search_label('passionfruit') then dube_site.search_label('passion fruit')
      when dube_site.search_label('pink peppercorn') then dube_site.search_label('pink pepper')
      when dube_site.search_label('redcurrant') then dube_site.search_label('red currant')
      when dube_site.search_label('sweet orange') then dube_site.search_label('orange')
      when dube_site.search_label('tonka') then dube_site.search_label('tonka bean')
      when dube_site.search_label('tonka beans') then dube_site.search_label('tonka bean')
      when dube_site.search_label('vanilla bean') then dube_site.search_label('vanilla')
      when dube_site.search_label('vanilla beans') then dube_site.search_label('vanilla')
      when dube_site.search_label('vanilla pod') then dube_site.search_label('vanilla')
      when dube_site.search_label('vanille') then dube_site.search_label('vanilla')
      when dube_site.search_label('vetyver') then dube_site.search_label('vetiver')
      when dube_site.search_label('violet leaves') then dube_site.search_label('violet leaf')
      when dube_site.search_label('virginian cedar') then dube_site.search_label('virginia cedar')
      when dube_site.search_label('ylang ylang') then dube_site.search_label('ylang-ylang')
      else dube_site.search_label(p_note)
    end;
$$;

create function dube_site.note_keys(p_notes text[])
returns text[]
language sql immutable strict parallel safe
security invoker
set search_path = ''
as $$
  select coalesce(array_agg(distinct key order by key), '{}'::text[])
  from (select dube_site.note_key(note) as key from unnest(p_notes) note) normalized
  where key <> '';
$$;

create index dube_site_dupe_note_search on dube_site.dupes using gin
  (dube_site.note_keys(top_notes || heart_notes || base_notes || unranked_notes));

create function dube_site.search_dupes_by_notes(
  p_notes text[], p_offset integer default 0, p_limit integer default 25
)
returns table (
  listing_id bigint, dupe_brand text, dupe_name text, dupe_image_url text,
  dupe_product_url text, original_id text, original_house text, original_name text
)
language sql stable
security invoker
set search_path = ''
as $$
  select d.listing_id, d.dupe_brand, d.dupe_name, d.dupe_image_url, d.dupe_product_url,
    o.id, o.house, o.name
  from dube_site.dupes d
  join dube_site.originals o on o.id = d.original_id
  where cardinality(p_notes) between 1 and 3
    and cardinality(dube_site.note_keys(p_notes)) > 0
    and dube_site.note_keys(d.top_notes || d.heart_notes || d.base_notes || d.unranked_notes)
      @> dube_site.note_keys(p_notes)
  order by d.vendor_count desc nulls last, d.dupe_name collate "C", d.listing_id
  offset least(greatest(coalesce(p_offset, 0), 0), 10000)
  limit least(greatest(coalesce(p_limit, 25), 1), 50);
$$;

revoke all on function dube_site.note_key(text), dube_site.note_keys(text[]),
  dube_site.search_dupes_by_notes(text[], integer, integer) from public, anon, authenticated, service_role;
grant execute on function dube_site.note_key(text), dube_site.note_keys(text[]),
  dube_site.search_dupes_by_notes(text[], integer, integer) to dube_site_reader;

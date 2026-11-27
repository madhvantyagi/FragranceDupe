create table public.dube_bench_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('review', 'saved', 'bottle_size', 'collection')),
  product_id text not null,
  value jsonb,
  updated_at timestamptz not null default now() check (isfinite(updated_at)),
  primary key (user_id, kind, product_id),
  constraint dube_bench_entry_key check (
    case when kind = 'collection' then product_id ~ '^(original|dupe|listing):[a-zA-Z0-9_-]{1,180}$'
      else product_id ~ '^[a-zA-Z0-9_-]{1,180}$'
    end
  ),
  constraint dube_bench_entry_value check (coalesce(case
    -- Keep a value-free removal marker so an older browser import can't restore a deleted item.
    when value is null then kind in ('review', 'saved', 'collection')
    when kind = 'saved' then value = 'true'::jsonb
    when kind = 'bottle_size' and jsonb_typeof(value) = 'number'
      then (value #>> '{}')::numeric between 0.01 and 10000
    when kind = 'review' and jsonb_typeof(value) = 'object' and jsonb_typeof(value->'scores') = 'object' then
      value ?& array['scores', 'text', 'wornHours']
      and value - array['scores', 'text', 'wornHours'] = '{}'::jsonb
      and jsonb_typeof(value->'text') = 'string' and char_length(value->>'text') <= 2000
      and jsonb_typeof(value->'wornHours') = 'string' and char_length(value->>'wornHours') <= 40
      and (value->'scores') - array['quality', 'similarity', 'longevity', 'projection', 'drydown', 'value'] = '{}'::jsonb
      and jsonb_build_array(value->'scores'->'quality', value->'scores'->'longevity',
        value->'scores'->'projection', value->'scores'->'drydown', value->'scores'->'value') <@ '[1,2,3,4,5]'::jsonb
      and value->'scores'->'similarity' in ('null'::jsonb, '1'::jsonb, '2'::jsonb, '3'::jsonb, '4'::jsonb, '5'::jsonb)
    when kind = 'collection' and jsonb_typeof(value) = 'object' then
      value ?& array['kind', 'id', 'name', 'house', 'edition', 'image', 'shelf']
      and value - array['kind', 'id', 'name', 'house', 'edition', 'image', 'shelf', 'sourceUrl'] = '{}'::jsonb
      and jsonb_typeof(value->'kind') = 'string' and jsonb_typeof(value->'id') = 'string'
      and product_id = (value->>'kind') || ':' || (value->>'id')
      and value->>'shelf' in ('wishlist', 'owned')
      and jsonb_typeof(value->'name') = 'string' and char_length(btrim(value->>'name')) between 1 and 300
      and jsonb_typeof(value->'house') = 'string' and char_length(btrim(value->>'house')) between 1 and 300
      and jsonb_typeof(value->'edition') = 'string' and char_length(value->>'edition') <= 300
      and jsonb_typeof(value->'image') = 'string' and char_length(value->>'image') <= 2048
      and (not (value ? 'sourceUrl') or (value->>'kind' = 'listing'
        and jsonb_typeof(value->'sourceUrl') = 'string' and char_length(value->>'sourceUrl') <= 2048))
    else false end, false))
);

alter table public.dube_bench_entries enable row level security;
revoke all on public.dube_bench_entries from public, anon, authenticated;
grant select, insert, update on public.dube_bench_entries to authenticated;

create policy dube_bench_read on public.dube_bench_entries
  for select to authenticated using ((select auth.uid()) = user_id);
create policy dube_bench_create on public.dube_bench_entries
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy dube_bench_update on public.dube_bench_entries
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

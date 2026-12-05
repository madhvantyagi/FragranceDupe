create table public.dube_dupe_suggestions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  visitor_id uuid default auth.uid() references auth.users (id) on delete set null,
  original_id text,
  original_name text,
  dupe_url text not null,
  review_status text not null default 'pending' check (review_status in ('pending', 'accepted', 'declined')),
  constraint dube_suggestion_original check (
    (original_id is not null and char_length(original_id) between 1 and 160 and original_name is null)
    or (original_id is null and original_name is not null and char_length(original_name) between 1 and 160
      and original_name = btrim(original_name) and original_name !~ '[[:cntrl:]]')
  ),
  constraint dube_suggestion_link check (
    octet_length(dupe_url) <= 2048
    and dupe_url ~ '^https?://[^/?#@]+([/?#].*)?$'
    and dupe_url !~ '[[:space:][:cntrl:]]'
    and position(chr(92) in dupe_url) = 0
  )
);

comment on table public.dube_dupe_suggestions is 'Visitor suggestions awaiting catalog review. Other originals use original_name.';
comment on column public.dube_dupe_suggestions.original_id is 'Published original ID at submission. Retained for review if the catalog is later refreshed or the ID retired.';

create unique index dube_dupe_suggestions_visitor_match on public.dube_dupe_suggestions
  (visitor_id, coalesce(original_id, ''), lower(coalesce(original_name, '')), md5(dupe_url))
  where visitor_id is not null;
create index dube_dupe_suggestions_review_queue on public.dube_dupe_suggestions (review_status, created_at desc);

alter table public.dube_dupe_suggestions enable row level security;
revoke all on table public.dube_dupe_suggestions from public, anon, authenticated;
grant insert (original_id, original_name, dupe_url) on public.dube_dupe_suggestions to authenticated;

create policy dube_submit_suggestion on public.dube_dupe_suggestions
  for insert to authenticated
  with check (
    (select auth.uid()) is not null
    and visitor_id = (select auth.uid())
    and (original_id is null or exists (
      select 1 from public.dube_web_originals o where o.id = dube_dupe_suggestions.original_id
    ))
  );

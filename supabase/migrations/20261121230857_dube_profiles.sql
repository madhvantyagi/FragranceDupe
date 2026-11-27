create table public.dube_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (
    display_name = btrim(display_name) and char_length(display_name) between 1 and 80
  ),
  created_at timestamptz not null default now()
);

alter table public.dube_profiles enable row level security;
revoke all on public.dube_profiles from public, anon, authenticated;
grant select on public.dube_profiles to authenticated;
grant insert (user_id, display_name), update (display_name) on public.dube_profiles to authenticated;

create policy dube_profile_read on public.dube_profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy dube_profile_create on public.dube_profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy dube_profile_update on public.dube_profiles
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

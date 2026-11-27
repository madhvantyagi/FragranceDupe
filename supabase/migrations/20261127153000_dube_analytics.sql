create schema dube_analytics;
revoke all on schema dube_analytics from public, anon, authenticated, service_role, dube_site_login;

create table dube_analytics.visits (
  visit_key text primary key,
  visitor_key text not null,
  member_key text,
  started_at timestamptz not null,
  active_seconds integer not null check (active_seconds between 0 and 7200),
  member_active_seconds integer not null check (
    member_active_seconds between 0 and active_seconds and (member_key is not null or member_active_seconds = 0)
  )
);

create table dube_analytics.logins (
  login_key text primary key,
  member_key text not null,
  logged_in_at timestamptz not null,
  country text
);

create index dube_analytics_visits_retention on dube_analytics.visits (started_at);
create index dube_analytics_logins_retention on dube_analytics.logins (logged_in_at);

create table dube_analytics.retention (
  singleton boolean primary key default true check (singleton),
  last_pruned_at timestamptz not null
);
insert into dube_analytics.retention (last_pruned_at) values ('-infinity');

alter table dube_analytics.visits enable row level security;
alter table dube_analytics.logins enable row level security;
alter table dube_analytics.retention enable row level security;
revoke all on all tables in schema dube_analytics from public, anon, authenticated, service_role, dube_site_login;

-- The migration owner reads only the matching Auth session and writes the private analytics tables.
-- Keep the search path empty and the writer limited to the authenticated backend database login.
create function dube_site.record_analytics(
  p_visit_key text, p_visitor_key text, p_active_seconds integer, p_member_key text,
  p_auth_session_id uuid, p_auth_user_id uuid, p_country text, p_login_key text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_time timestamptz := statement_timestamp();
  cutoff timestamptz := event_time - interval '90 days';
  is_login boolean := p_login_key is not null;
  seconds integer;
  visit dube_analytics.visits%rowtype;
  pruned integer;
  visits_pruned integer;
begin
  if p_visit_key is null or p_visit_key !~ '^[0-9a-f]{64}$'
    or p_visitor_key is null or p_visitor_key !~ '^[0-9a-f]{64}$'
    or p_active_seconds is null or p_active_seconds not between 0 and 7200
    or (p_member_key is not null and p_member_key !~ '^[0-9a-f]{64}$')
    or (is_login and (p_login_key !~ '^[0-9a-f]{64}$' or p_member_key is null
      or p_auth_session_id is null or p_auth_user_id is null
      or (p_country is not null and p_country !~ '^[A-Z]{2}$')))
    or (not is_login and (p_auth_session_id is not null or p_auth_user_id is not null or p_country is not null)) then
    return false;
  end if;

  if is_login and not exists (
    select 1 from auth.sessions s
    where s.id = p_auth_session_id and s.user_id = p_auth_user_id
      and s.created_at between event_time - interval '10 minutes' and event_time + interval '15 seconds'
  ) then
    return false;
  end if;

  -- Allow one short reporting interval on first sight and bound later claims by server time.
  seconds := least(p_active_seconds, 30);
  insert into dube_analytics.visits (visit_key, visitor_key, member_key, started_at, active_seconds, member_active_seconds)
  values (p_visit_key, p_visitor_key, p_member_key, event_time, seconds,
    case when p_member_key is not null and not is_login then seconds else 0 end)
  on conflict (visit_key) do nothing;

  if not found then
    select * into visit from dube_analytics.visits v where v.visit_key = p_visit_key for update;
    if not found or visit.visitor_key <> p_visitor_key or visit.started_at < cutoff
      or (p_member_key is not null and visit.member_key is not null and visit.member_key <> p_member_key) then
      return false;
    end if;

    seconds := greatest(visit.active_seconds,
      least(p_active_seconds, floor(extract(epoch from event_time - visit.started_at))::integer + 30));
    update dube_analytics.visits v
    set active_seconds = seconds,
      member_key = coalesce(v.member_key, p_member_key),
      member_active_seconds = v.member_active_seconds + case
        when not is_login and p_member_key = v.member_key then seconds - v.active_seconds else 0 end
    where v.visit_key = p_visit_key;
  end if;

  if is_login then
    insert into dube_analytics.logins (login_key, member_key, logged_in_at, country)
    values (p_login_key, p_member_key, event_time, p_country)
    on conflict (login_key) do nothing;
  end if;

  -- Opportunistic cleanup avoids a scheduler dependency. Skip an already-running purge.
  if exists (
    select 1 from dube_analytics.retention where last_pruned_at <= event_time - interval '1 hour'
  ) and pg_try_advisory_xact_lock(hashtextextended('dube_analytics.retention', 0)) then
    if exists (
      select 1 from dube_analytics.retention where last_pruned_at <= event_time - interval '1 hour'
    ) then
      delete from dube_analytics.visits v using (
        select visit_key from dube_analytics.visits where started_at < cutoff
        order by started_at limit 2000 for update skip locked
      ) expired where v.visit_key = expired.visit_key;
      get diagnostics visits_pruned = row_count;

      delete from dube_analytics.logins l using (
        select login_key from dube_analytics.logins where logged_in_at < cutoff
        order by logged_in_at limit 2000 for update skip locked
      ) expired where l.login_key = expired.login_key;
      get diagnostics pruned = row_count;

      -- Let the next write continue a full batch; keep the common path light when caught up.
      if greatest(visits_pruned, pruned) < 2000 then
        update dube_analytics.retention set last_pruned_at = event_time;
      end if;
    end if;
  end if;

  return true;
end;
$$;
revoke all on function dube_site.record_analytics(text, text, integer, text, uuid, uuid, text, text)
  from public, anon, authenticated, service_role, dube_site_reader;
grant execute on function dube_site.record_analytics(text, text, integer, text, uuid, uuid, text, text)
  to dube_site_login;

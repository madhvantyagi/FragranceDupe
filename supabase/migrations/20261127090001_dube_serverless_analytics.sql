-- Provision only the SHA-256 digest of the Vercel ingest secret after applying this migration.
create table dube_analytics.ingest_secret (
  singleton boolean primary key check (singleton),
  secret_sha256 bytea not null check (pg_catalog.octet_length(secret_sha256) = 32)
);

alter table dube_analytics.ingest_secret enable row level security;
revoke all on dube_analytics.ingest_secret from public, anon, authenticated, service_role, dube_site_login;

-- Own the public entry point with a role that can read one digest and invoke the private writer.
create role dube_analytics_rpc nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant dube_analytics_rpc to current_user;
grant usage on schema dube_analytics, dube_site to dube_analytics_rpc;
grant select (singleton, secret_sha256) on dube_analytics.ingest_secret to dube_analytics_rpc;
create policy dube_rpc_read_ingest_secret on dube_analytics.ingest_secret
  for select to dube_analytics_rpc using (singleton);
grant execute on function dube_site.record_analytics(text, text, integer, text, uuid, uuid, text, text)
  to dube_analytics_rpc;

create function public.dube_ingest_analytics(
  p_secret text, p_visit_key text, p_visitor_key text, p_active_seconds integer, p_member_key text,
  p_auth_session_id uuid, p_auth_user_id uuid, p_country text, p_login_key text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  expected_digest bytea;
  supplied_digest bytea;
  difference integer := 0;
begin
  if p_secret is null or pg_catalog.octet_length(p_secret) <> 43
    or p_secret !~ '^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$' then
    return false;
  end if;

  select secret_sha256 into expected_digest
  from dube_analytics.ingest_secret
  where singleton;
  if not found then
    return false;
  end if;

  supplied_digest := pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8'));
  -- Check all digest bytes before branching on the result.
  for i in 0..31 loop
    difference := difference | (pg_catalog.get_byte(expected_digest, i) # pg_catalog.get_byte(supplied_digest, i));
  end loop;
  if difference <> 0 then
    return false;
  end if;

  return dube_site.record_analytics(p_visit_key, p_visitor_key, p_active_seconds, p_member_key,
    p_auth_session_id, p_auth_user_id, p_country, p_login_key);
end;
$$;

revoke all on function public.dube_ingest_analytics(text, text, text, integer, text, uuid, uuid, text, text)
  from public, anon, authenticated, service_role, dube_site_login, dube_site_reader;
grant execute on function public.dube_ingest_analytics(text, text, text, integer, text, uuid, uuid, text, text)
  to anon;

grant create on schema public to dube_analytics_rpc;
alter function public.dube_ingest_analytics(text, text, text, integer, text, uuid, uuid, text, text)
  owner to dube_analytics_rpc;
revoke create on schema public from dube_analytics_rpc;

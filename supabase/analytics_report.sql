-- Run as the migration owner from a private SQL session.
-- Each result covers the rolling 90-day window. Zero-second visits count in the average.
-- Visitors are opted-in browser tokens, which can reset. Keep row-level results private.
-- Storage pruning runs opportunistically on ingestion. For a strict physical retention
-- deadline during periods without traffic, schedule a privileged cleanup outside the app.

begin isolation level repeatable read read only;

with visit_summary as (
  select count(distinct visitor_key) as opted_in_unique_browsers,
    count(distinct visitor_key) filter (where member_key is null) as browsers_with_anonymous_visits,
    count(*) as visits,
    round(avg(active_seconds), 1) as average_active_seconds
  from dube_analytics.visits
  where started_at >= now() - interval '90 days'
), login_summary as (
  select count(*) as logins, count(distinct member_key) as unique_members_signed_in
  from dube_analytics.logins
  where logged_in_at >= now() - interval '90 days'
)
select * from visit_summary cross join login_summary;

select coalesce(country, 'Unknown') as country, count(*) as logins,
  count(distinct member_key) as unique_members_signed_in
from dube_analytics.logins
where logged_in_at >= now() - interval '90 days'
group by country
order by logins desc, country;

with member_visits as (
  select member_key, count(*) as visits, sum(member_active_seconds) as active_seconds
  from dube_analytics.visits
  where member_key is not null and started_at >= now() - interval '90 days'
  group by member_key
), member_logins as (
  select member_key, count(*) as logins
  from dube_analytics.logins
  where logged_in_at >= now() - interval '90 days'
  group by member_key
)
select member_key, coalesce(visits, 0) as visits, coalesce(logins, 0) as logins,
  coalesce(active_seconds, 0) as active_seconds
from member_visits full join member_logins using (member_key)
order by active_seconds desc, member_key;

select visitor_key, count(*) as visits, sum(active_seconds) as active_seconds
from dube_analytics.visits
where started_at >= now() - interval '90 days'
group by visitor_key
order by active_seconds desc, visitor_key;

commit;

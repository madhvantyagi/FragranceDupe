-- Reviewed seller observations. Raw evidence hashes are restricted to database operators.
create table public.dube_web_dupe_offers (
  offer_id text primary key check (offer_id ~ '^[a-f0-9]{64}$'),
  listing_id bigint not null references dube_catalog.listings(id),
  variant_key text not null check (length(variant_key) between 1 and 2048),
  listing_url dube_catalog.https_url not null,
  offer_url dube_catalog.https_url not null,
  market_country text not null check (market_country ~ '^[A-Z]{2}$'),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  format text not null check (format in ('spray', 'oil')),
  size_ml numeric(8,4) not null check (size_ml > 0 and size_ml <= 1000),
  price numeric(11,4) not null check (price > 0),
  checked_at timestamptz not null check (isfinite(checked_at)),
  source_url dube_catalog.https_url not null,
  evidence_sha256 text not null check (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  prior_source_url dube_catalog.https_url not null,
  prior_evidence_sha256 text not null check (prior_evidence_sha256 ~ '^[a-f0-9]{64}$'),
  prior_checked_at timestamptz not null check (isfinite(prior_checked_at)),
  check (prior_checked_at < checked_at),
  unique (listing_id, market_country, currency, variant_key)
);

alter table public.dube_web_dupe_offers enable row level security;
revoke all on public.dube_web_dupe_offers from public, anon, authenticated, service_role;
grant select (offer_id, listing_id, offer_url, market_country, currency, format, size_ml, price, checked_at)
  on public.dube_web_dupe_offers to authenticated;

create policy dube_read_current_reviewed_offers on public.dube_web_dupe_offers for select to authenticated
using (
  (select auth.uid()) is not null
  and checked_at between now() - interval '30 days' and now()
  and exists (
    select 1 from public.dube_web_dupes d
    where d.listing_id = dube_web_dupe_offers.listing_id
      and d.dupe_product_url = dube_web_dupe_offers.listing_url
      and d.market_country = dube_web_dupe_offers.market_country
  )
);

# Dube catalog database

The private `dube_catalog` schema stores 5,662 active listings across 30 brands, including 932 with a retailer rating and count. The `dube_site` schema serves a published copy of 2,749 source-backed listings across 1,557 original fragrance groups. Administrators can inspect the other 2,913 listings in `dube_catalog.verification_review`.

| Table | Data |
| --- | --- |
| `brands` | Stable brand IDs and display names |
| `originals` | An original identity, its house and edition when known, and its identity source |
| `listings` | Retailer products with an original ID, notes, product and image URLs, rating snapshots, and seller evidence |
| `originals_with_dupes` | Originals with active listings, with counts for products and seller brands |
| `original_dupes` | One row per linked dupe with its original name, house, edition, and seller target |
| `original_mapping_review` | Admin view of listings with an unconfirmed house or no reliable original match |
| `source_records` | Exact catalog rows, the 5,191-item review queue, previous frontend listings and prices, bottle offers, brand coverage, and audit records |
| `import_runs` and `import_staging` | Snapshot history and transactionally applied import batches |
| `website_originals` and `website_dupes` | Searchable original groups and the dupes with evidence for both the original and the attribution |
| `verification_runs`, `original_audits`, and `listing_audits` | Audit runs, original verdicts, exact source links, and prior mapping values |
| `verification_review` | Active listings held out of the verified search, with their review verdict |

## Search and display

The backend connects with `dube_site_login`, which inherits `dube_site_reader`. It can read the published originals and dupes and call their search functions. Source data, audits, publisher functions, and other application schemas are outside its privileges. Keep both schemas out of Supabase's exposed schemas. Browser roles cannot query either schema.

Search for the original by name, house, or edition. Use its ID to load the linked dupes. The verified search is case- and accent-insensitive, supports incomplete words, and caps results at 50 per call. Results retain separate links for the seller or comparison claim and the original identity.

~~~sql
select * from dube_site.search_originals('Creed Aventus');

select * from dube_site.list_dupes('aventus');
~~~

The older `search_originals`, `original_dupes`, and `search_listings` remain available for inspecting the source catalog.

### Connect the website

Store `DUBE_DATABASE_URL` for the restricted login as a server secret. The existing project credential was provisioned in `.local-data/dube-backend.env`, which is excluded from Git and the website build. Download the project CA from Database Settings → SSL Configuration and set `DUBE_DB_CA_FILE` to its absolute path. Remote connections verify both the certificate and the hostname. [Supabase TLS configuration](https://supabase.com/docs/guides/platform/ssl-enforcement)

Run the connection check before deploying. The pool checks the login's privileges when it opens a connection.

~~~sh
DUBE_DB_CA_FILE=/absolute/path/to/prod-ca-2021.crt \
  node --env-file=.local-data/dube-backend.env server/check-db.mjs
~~~

Build the site with `npm run build` and run `npm start` in the environment that owns the database secret. The server serves the built frontend and `/api/catalog/` from the same origin. It binds to `127.0.0.1:4176` by default. Static hosting alone renders the featured catalog.

- `GET /api/catalog/originals?q=creed+aventus&offset=0` returns the paged search and `nextOffset`.
- `GET /api/catalog/originals/aventus?offset=0` returns the original, its linked dupes, and `nextOffset`.

### Public deployment

Put a TLS reverse proxy or managed edge in front of the loopback service. Set `DUBE_PUBLIC_ORIGIN` to the canonical HTTPS origin without a trailing slash. For per-visitor limits behind a proxy, set `DUBE_TRUSTED_PROXIES` to the immediate proxy IPs and have it overwrite `X-Real-IP` from its trusted client address. Keep the origin private and apply limits at the edge as well. Application rate limits are per server process.

The backend limits requests per client and caps database work at four concurrent lookups per process. It caches successful results and can serve recent cached pages for up to 15 minutes during a database outage. Uncached lookups return a retryable error when Postgres is unavailable. Monitor `/healthz` for the frontend process and an actual `/api/catalog/originals` lookup for catalog availability. Public results are visible to visitors, so the limits reduce bulk scraping. Private audit data and server credentials stay behind the database role.

For split hosting the Vercel function authenticates to the API-only backend with a server-side token. See [Deployment](../docs/deployment.md).

Search uses the published originals' GIN text index. Blank browse requests use a separate index ordered by listing count and name. Both paths return a bounded page. Clients debounce requests and skip single-letter searches. The current index and query plans suit the published catalog. If measured latency increases as the catalog grows, recheck common prefixes and deep pagination before changing the search service.

An original's `identity_status` describes the evidence behind its name.

- `curated` has a profile from the original catalog.
- `manufacturer_verified` has a name and any recorded edition checked against the original house's site.
- `seller_named` has a perfume and house identified by retail source data.
- `seller_reference` has a seller label and an unconfirmed house. The source-specific ID keeps ambiguous names from merging across sellers. The default original search omits these records.

`mapping_kind` identifies who made the dupe claim. `brand` denotes a seller-stated inspiration and `reported` denotes a sourced comparison. A manufacturer source verifies the original's identity. The dupe claim still comes from the seller or comparison source. The concentration can be blank when the seller names an edition such as Elixir and gives no explicit concentration.

Administrators can inspect `source_records` in Supabase's Table Editor by filtering `kind`. Use SQL for full-text searches across archived evidence and data, for example:

~~~sql
select title, payload
from dube_catalog.source_records
where kind = 'review'
  and to_tsvector('simple'::regconfig, title || ' ' || payload::text)
      @@ plainto_tsquery('simple'::regconfig, 'bergamot')
order by title
limit 25;
~~~

## Apply and verify a catalog snapshot

Apply the migration in `migrations/` once with the Supabase deployment tool. Generate the import from the audited CSV and the repository's existing catalog data:

~~~sh
python3 -m scripts.fragrance_catalog.prepare_supabase
~~~

The command verifies that the catalog and source-audit inventories agree. It resolves original identities from source labels and uses the cached storefront data when present. It then produces a staging CSV and prints its batch hash and counts. For a direct Postgres connection, use `psql -f supabase/import_catalog.sql` with the administrator connection to load and apply the batch. For Supabase Table Editor, import the staging CSV into `dube_catalog.import_staging`, then call `dube_catalog.apply_import` with the printed hash in SQL Editor.

Run `python3 -m scripts.fragrance_catalog.identify_originals` to generate spreadsheet-ready original and listing-to-original tables in `artifacts/supabase/originals/`.

The import verifies expected row counts before changing the catalog and serializes concurrent applications. Retrying a completed hash returns its original result. An accepted snapshot retires listings absent from that snapshot. The source archive retains every imported snapshot.

Run `supabase/verify_catalog.sql` as administrator after import. It checks counts, permissions, rejection of incomplete batches, retry safety, retired-row visibility, search and pagination. Its test writes are rolled back.

## Verify the original and dupe claims

The evidence audit checks the original identity and the retailer's dupe claim separately. `original-verification.csv` records supporting original-house sources, exact catalog references, and weaker candidates. `dupe-verification.csv` joins that evidence to each listing's seller statement or attributed comparison. Both live and cached source observations are labeled. Reports live in `artifacts/supabase/verification/`.

An original family can be corroborated while the seller's intended edition remains unresolved. A seller's comparison also only establishes the reported claim. Keep edition-specific claims, seller statements, and reported comparisons identifiable when displaying results.

The local reference checker uses name, house, and concentration where stated. It skips conflicting reference entries and keeps unanchored title matches as candidates. The audit uses the [Parfumo 59K snapshot](https://github.com/JennyIseev/fragrance-analysis/tree/main/data), [Fragrantica.com Fragrance Dataset](https://www.kaggle.com/datasets/olgagmiufana1/fragrantica-com-fragrance-dataset), and [Scento Perfume Database](https://github.com/Scento-com/perfume-dataset). A missing result in these snapshots leaves the identity unresolved.

~~~sh
python3 -m scripts.fragrance_catalog.reference_check --source parfumo path/to/parfumo.csv.gz
python3 -m scripts.fragrance_catalog.reference_check --source fragrantica path/to/fragrantica.zip
python3 -m scripts.fragrance_catalog.reference_check --source scento path/to/scento.csv
python3 -m scripts.fragrance_catalog.verification_report
~~~

Generate a verification batch using the exact active snapshot hash returned by `import_runs`.

~~~sh
python3 -m scripts.fragrance_catalog.prepare_verified_import "$DUBE_SNAPSHOT"
psql -f supabase/import_verification.sql
psql -f supabase/verify_verified_catalog.sql
~~~

The verification transaction checks the active listing IDs, product URLs, and prior original links before applying corrections. The import refreshes both published views in the same transaction. The previous publication remains readable until a replacement is verified and published. A complete retry returns the prior run's counts.

For duplicate original reviews, run `psql -f supabase/audit_original_alias_candidates.sql` against the publication. Check both the cited product and the listing's stated target edition before choosing a canonical record.

Apply the reviewed-original-aliases migration before deploying a backend that reads `dube_site.original_aliases`. Apply `supabase/reviewed_original_aliases.sql` to the same database to publish the reviewed corrections. It checks the exact original identities, retains listing audit history, and leaves legacy IDs resolvable through the updated backend.

# Deploy DupeFragrance

Vercel hosts the React site. Browsers with a Supabase session call one bounded Supabase database function for catalog search and details. The hosted site needs no separate Node service or database password.

## Release steps

1. Apply the Supabase migrations from `supabase/migrations/`. Confirm the published catalog and its photo and alias data exist before deploying the frontend.
2. Link the GitHub repository to Vercel as a Vite project. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the existing Supabase project. Redeploy after changing build-time settings.
3. Enable **Allow anonymous sign-ins** under **Authentication → Sign In / Providers** in Supabase. For a shared project, review the RLS policies and grants first because Supabase gives guest sessions the `authenticated` database role.
4. Open the hosted site in a fresh browser profile. Browse the catalog, save a review, and add a fragrance to the wishlist. Reload to verify persistence. From a separate browser profile, confirm the first guest's entries are private.

The Supabase function runs with the visitor’s session permissions and returns up to 24 results per call. Its read-only tables contain published catalog fields and are protected by row-level security. The private catalog and analytics schemas stay inaccessible to browser roles. Profiles and account entries use owner-only row-level security. After publishing a new verified catalog revision, run `select dube_site.refresh_web_catalog();` as the database owner to update the browser projections. [Supabase function permissions](https://supabase.com/docs/guides/database/functions#function-privileges)

## Local preview

Use Node 24.x. From the repository root:

~~~sh
npm ci
VITE_DUBE_LOCAL_CATALOG=1 npm run build
DUBE_DB_CA_FILE="$PWD/.local-data/supabase-prod-ca-2021.crt" \
  PORT=4182 node --env-file=.env.local --env-file=.local-data/dube-backend.env server/index.mjs
~~~

Open `http://127.0.0.1:4182/#/fragrances`. The URL in `.local-data/dube-backend.env` uses the restricted Supabase login. The CA file comes from the Supabase dashboard. Keep the local directory and credentials out of Git.

### Prepare bottle photos after a catalog refresh

The application prefers prebuilt WebP thumbnails from `public/images/catalog/` and uses retailer photos for listings outside that set. Generate the thumbnails from a machine with the read-only catalog connection and ImageMagick installed.

~~~sh
node --env-file=.local-data/dube-local-test.env scripts/prepare-bottle-photos.mjs --originals 24
~~~

Use the environment file for the snapshot you want to publish. Set `DUBE_DB_CA_FILE` on a remote connection. The number selects that many originals ordered by listing count, plus the featured collection. Use zero to prepare featured photos alone. The script reuses existing thumbnails. Include the generated images and `src/data/bottle-thumbnails.json` together when building or deploying. Page requests serve these files directly, with no runtime conversion or retailer-image proxy.

### Tests

~~~sh
npm test
npm run check:catalog
npx playwright install chromium
npm run test:e2e
node --env-file=.local-data/dube-local-test.env scripts/measure-catalog.mjs
~~~

The browser suite builds the site and starts a temporary server on a private loopback port. It needs the local PostgreSQL catalog snapshot referenced by `.local-data/dube-local-test.env` and the public frontend Supabase settings in `.env.local`. It supplies a synthetic identity, exercises real SQL, and prints the temporary screenshot directory. To use a specific installed Chrome, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its executable path. The timing script performs 20 sequential reads per query on the local snapshot.

See the [release review](security-performance.md) for the latest results and the [earlier QA results](backend-qa.md) for historical comparisons.

## Guest sessions

Supabase assigns each new guest a random UUID and supplies a signed session. The browser keeps the session across visits. Clearing site data or using another browser starts a separate guest profile. Existing signed-in sessions can still use their saved data while those sessions remain valid.

`public.dube_profiles` stores the visitor ID, display name, and creation time. The account table `public.dube_bench_entries` stores private reviews, saved dupes, bottle sizes, and collection entries under the same ID. Owner-only row-level security uses the verified Supabase user ID for reads and writes. The comparison tray stays in the browser.

## Vercel Web Analytics

Open **fragrancedupe → Analytics** in the Vercel dashboard to see visitors, page views, top sections, referrers, and countries. The production frontend uses `@vercel/analytics` to count page views by default. Visitors can turn it off under **Analytics preferences** in the footer. Prior opt-outs and browser privacy signals are respected.

The site reports section names for hash-based navigation. URLs sent by the app exclude search terms, item identifiers, and fragments. Guest IDs and the contents of saved items and reviews are outside the reporting data. For a smoke test, open production in a fresh browser session and navigate between sections. The dashboard should show a page view for each visited section. Disable the preference and confirm further page views stop.

## Private usage analytics

Apply the private analytics migration before enabling collection. Configure the following in Vercel Production:

| Setting | Value |
| --- | --- |
| `DUBE_SUPABASE_PUBLISHABLE_KEY` | The existing Supabase public key, also available to the server function |
| `DUBE_ANALYTICS_SECRET` | A random base64url HMAC key, marked Sensitive. Keep it stable across deployments. |
| `DUBE_ANALYTICS_DATABASE_URL` | The restricted `dube_site_login` connection through Supabase’s IPv4 session pooler, marked Sensitive |
| `DUBE_DB_CA_PEM` | The project’s Supabase CA certificate for verifying the pooler connection |
| `VITE_DUBE_ANALYTICS` | Set to `1` after configuring the server function. |

The Vercel Function verifies member tokens and calls the existing private analytics writer through validated TLS. Its role has permission to execute the writer, with no access to the analytics tables. The frontend catalog uses the HTTPS API independently.


Open **WORT → SQL Editor** in Supabase, paste [`supabase/analytics_report.sql`](../supabase/analytics_report.sql), then click **Run**. The four queries provide:

- Opted-in unique browsers, visits, average active seconds per visit, successful sign-ins, and distinct signed-in members.
- Sign-ins and distinct members by approximate country. VPNs and proxies can affect the location. Missing locations appear as `Unknown`.
- Active time and sign-in counts grouped by pseudonymous member. Browser totals also include activity before sign-in.
- Active time grouped by pseudonymous browser. Different browsers, cleared storage, and opting out and back in can produce different visitor identifiers.

Analytics starts after the visitor selects **Analytics preferences → Share usage analytics** in the footer. The browser must be visible and focused, with activity in the last minute, for time to accrue. A tab resumes the same visit across reloads and starts a new visit after 30 minutes of inactivity. Guest enrollment contributes to browser counts only. The sign-in metrics cover historical OAuth events.

Reports cover 90 days and contain no email addresses, raw IP addresses, exact locations, or browsed URLs. The analytics tables are private. Old rows are removed in batches on ingestion. If collection is paused for an extended period, the database owner can run a scheduled cleanup of expired rows. Turning off the browser preference stops future collection from that browser. Keep row-level reports inside the owner dashboard.

For a production smoke test, open the canonical Vercel URL in a fresh browser. Verify the network shows no `/api/analytics` requests before opt-in, then opt in, record foreground activity, and refresh. Check that the same browser appears and active seconds increase. Verify that opting out stops new requests. Confirm browser roles cannot call the private writer or read the analytics tables.

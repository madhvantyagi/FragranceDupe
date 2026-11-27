# Deploy DupeFragrance

Vercel hosts the React site. Signed-in browsers call one bounded Supabase database function for catalog search and details. The hosted site needs no separate Node service or database password.

## Release steps

1. Apply the Supabase migrations from `supabase/migrations/`. Confirm the published catalog and its photo and alias data exist before deploying the frontend.
2. Link the GitHub repository to Vercel as a Vite project. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the existing Supabase project. Redeploy after changing build-time settings.
3. In Supabase Auth URL Configuration, add the exact hosted frontend callback under **Redirect URLs**, such as `https://fragrancedupe.vercel.app/auth/callback`. Keep the existing Site URL when this Auth project is shared by other apps.
4. In the Google OAuth web client, add the frontend origin under **Authorized JavaScript origins** and use `https://wrqxbjfcsosggliphnze.supabase.co/auth/v1/callback` under **Authorized redirect URIs**.
5. Sign in through the hosted site. Browse and paginate the catalog, open Aventus, then search by two notes and add a result to Layer Colognes. Sign out and confirm a signed-out RPC call is denied.

The Supabase function runs with the signed-in user’s permissions and returns up to 24 results per call. Its read-only tables contain published catalog fields and are protected by row-level security. The private catalog and analytics schemas stay inaccessible to browser roles. Profiles and account entries use owner-only row-level security. After publishing a new verified catalog revision, run `select dube_site.refresh_web_catalog();` as the database owner to update the browser projections. [Supabase function permissions](https://supabase.com/docs/guides/database/functions#function-privileges)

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

## Google sign-in

In the Google Cloud OAuth web client, add
`https://wrqxbjfcsosggliphnze.supabase.co/auth/v1/callback` under **Authorized redirect URIs**.

Enable Google under **Authentication → Sign In / Providers** in the WORT Supabase project.
Enter the Google web client ID and the client secret there. Add
`http://127.0.0.1:4182/auth/callback` to Supabase **Authentication → URL Configuration → Redirect URLs**.
If previewing on port 4183, add `http://127.0.0.1:4183/auth/callback` as well. When deploying,
add the production origin with the same `/auth/callback` path. Keep an existing Site URL if used by another app.

Set `VITE_SUPABASE_URL` to `https://wrqxbjfcsosggliphnze.supabase.co` and
`VITE_SUPABASE_PUBLISHABLE_KEY` to the project's publishable API key in the Vercel build
environment or a local `.env.local`. The Google client secret belongs in the Supabase provider settings.

`public.dube_profiles` stores a user ID, display name, and creation time. The account screen reads
the email from Supabase Auth. The profile table allows signed-in users to read and edit their own row.

Before deploying account persistence, apply `20261123212457_dube_bench_entries.sql`. This table
stores private reviews, saved dupes, bottle sizes, and collection entries. Supabase row-level security
limits reads and writes to the signed-in owner. Old browser data with a matching account ID imports
on sign-in without replacing existing rows. The comparison tray is stored in the browser.

On staging, save a review and add a fragrance to the collection. Sign in with the same account in a
fresh browser profile and confirm both appear. Verify that a different account sees its own collection
and reviews, and that a rejected save leaves the review form open for retry.

## Usage analytics

Apply the serverless analytics migration before enabling collection. Configure the following in Vercel Production:

| Setting | Value |
| --- | --- |
| `DUBE_SUPABASE_PUBLISHABLE_KEY` | The existing Supabase public key, also available to the server function |
| `DUBE_ANALYTICS_SECRET` | A random base64url HMAC key, marked Sensitive. Keep it stable across deployments. |
| `DUBE_ANALYTICS_INGEST_SECRET` | A different string generated from 32 random bytes encoded as unpadded base64url. Mark it Sensitive. |
| `VITE_DUBE_ANALYTICS` | Set to `1` only after setting the other variables and provisioning the digest. |

Store only the SHA-256 digest of the ingest secret in `dube_analytics.ingest_secret`. Generate it locally and upsert the singleton row as the database owner. The analytics Vercel Function verifies member tokens and submits pseudonymous events to the guarded writer. A Supabase secret or service-role key is unnecessary.


Open **WORT → SQL Editor** in Supabase, paste [`supabase/analytics_report.sql`](../supabase/analytics_report.sql), then click **Run**. The four queries provide:

- Opted-in unique browsers, visits, average active seconds per visit, successful sign-ins, and distinct signed-in members.
- Sign-ins and distinct members by approximate country. VPNs and proxies can affect the location. Missing locations appear as `Unknown`.
- Active time and sign-in counts grouped by pseudonymous member. Browser totals also include activity before sign-in.
- Active time grouped by pseudonymous browser. Different browsers, cleared storage, and opting out and back in can produce different visitor identifiers.

Analytics starts after the visitor selects **Analytics preferences → Share usage analytics** on the sign-in screen or in the footer. The browser must be visible and focused, with activity in the last minute, for time to accrue. A tab resumes the same visit across reloads and a Google sign-in redirect, and starts a new visit after 30 minutes of inactivity. Successful sign-ins deduplicate against a verified Supabase session. Restoring or refreshing an existing session does not count as a new login.

Reports cover 90 days and contain no email addresses, raw IP addresses, exact locations, or browsed URLs. The analytics tables are private. Old rows are removed in batches on ingestion. If collection is paused for an extended period, the database owner can run a scheduled cleanup of expired rows. Turning off the browser preference stops future collection from that browser. Keep row-level reports inside the owner dashboard.

For a production smoke test, open the canonical Vercel URL in a fresh browser. Verify the network shows no `/api/analytics` requests before opt-in, then opt in, record foreground activity, complete Google sign-in and refresh. Check that the same browser appears, active seconds increase, one sign-in is recorded, and the country is the expected approximate result. Verify that opting out stops new requests. Confirm that the Supabase writer returns false for a missing or incorrect ingest secret and that signed-in browser roles cannot read the analytics tables.

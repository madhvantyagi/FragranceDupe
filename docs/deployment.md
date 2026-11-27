# Deploy DupeFragrance

The React frontend is in `src/`. Vercel builds it into `dist/` and runs the same-origin catalog and analytics proxies in `api/`. The Node API in `server/` deploys from the same GitHub repo. Supabase holds the catalog, private accounts, and opt-in analytics.

## Connect the production URLs

1. Select the release branch on both hosts. Verify the photo, alias and account-entry migrations in Supabase. Apply the analytics migration before enabling collection. In Render, configure the restricted database connection, CA certificate, publishable Supabase key and shared proxy secret. Check `https://<render-service>/healthz`.
2. In the Vercel production environment, set `DUBE_BACKEND_ORIGIN` to the exact Render HTTPS origin without a path or trailing slash. Set the same `DUBE_PROXY_SECRET`, plus `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the existing Supabase project. Set `VITE_DUBE_ANALYTICS=1` after the Render writer is ready. Redeploy after changing build-time settings.
3. In Supabase Auth URL Configuration, set **Site URL** to the canonical Vercel or custom frontend origin and allow **Redirect URL** `https://<frontend>/auth/callback`. For a staging frontend, allow its exact callback too.
4. In the Google OAuth web client, add the frontend origin under **Authorized JavaScript origins** and verify the authorized redirect URI is `https://wrqxbjfcsosggliphnze.supabase.co/auth/v1/callback`. Google returns to Supabase first. Supabase returns the visitor to the frontend.
5. Visit `https://<frontend>/#/layer-clones`, complete Google sign-in, find a clone by note and add it. A successful search checks the Vercel proxy, Render and database together.

## Local preview

Use Node 24.x. From the repository root:

~~~sh
npm ci
npm run build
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

## Backend on Render

Import `render.yaml` as a Blueprint, or create a Node Web Service with build command `npm ci --omit=dev`, start command `npm start`, and health path `/healthz`. The Blueprint uses Render's free plan. Render spins down free services after 15 minutes of inactivity. The first catalog request after idle may time out while the service wakes, and analytics can miss short visits during that window. [Render pricing](https://render.com/pricing) · [Free service limits](https://render.com/docs/free)

| Setting | Value |
| --- | --- |
| `DUBE_API_ONLY` | `1` |
| `DUBE_DATABASE_URL` | Server-only connection string for `dube_site_login` |
| `DUBE_DB_CA_PEM` | Supabase's CA certificate in PEM format |
| `DUBE_PROXY_SECRET` | A random, private base64url token of at least 32 characters |
| `DUBE_ANALYTICS_SECRET` | An independent random base64url token of at least 32 characters used to pseudonymize analytics identifiers. Keep it stable for reporting across releases. |
| `DUBE_SUPABASE_PUBLISHABLE_KEY` | The same project's public `sb_publishable_…` key, used by the backend to verify member sessions with Supabase Auth |

For an existing Render service using a secret file, `DUBE_DB_CA_FILE=/etc/secrets/prod-ca-2021.crt` also works. Use the direct database connection if the backend host reaches IPv6. For an IPv4-only host, copy the **Session pooler** host from Supabase's **Connect** panel. Use port 5432 and username `dube_site_login.<project-ref>` with the restricted login's password. [Render secret files](https://render.com/docs/configure-environment-variables#secret-files) · [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)

## Frontend on Vercel

Import the same repo as a Vite project. Keep the root at the repository root and use the checked-in `vercel.json`. Set these values on the Vercel server environment:

| Setting | Value |
| --- | --- |
| `DUBE_BACKEND_ORIGIN` | The backend's HTTPS origin without a trailing slash |
| `DUBE_PROXY_SECRET` | The same server-only token set on the backend |

The frontend sends its Supabase access token to same-origin catalog routes. The Vercel function supplies a separate proxy credential, passes the member token, and forwards the platform client IP when available. Render verifies the member with Supabase before serving the database or a cached result. Authenticated API responses use `no-store`. Keep database credentials on Render. [Vercel request headers](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for)

Before public launch, configure Vercel Firewall rate limits for `/api/catalog`, its `/api/catalog/` descendants and `/api/analytics`. Start in logging mode, observe normal traffic including shared IPs, then enable enforcement. Configure usage alerts for your plan. The app's in-process limits apply after a request reaches the service. Render documents automatic network DDoS protection. [Vercel WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) · [Vercel spend management](https://vercel.com/docs/spend-management) · [Render DDoS protection](https://render.com/docs/ddos-protection)

On a staging domain, check that Render's `/healthz` returns 200, direct catalog reads on Render return 403, and a signed-out catalog read on Vercel returns 401. Complete Google sign-in, open Aventus, search by two notes, and sign out. Repeat the signed-out check. Verify authenticated responses carry `no-store`, static photos are cached, and the firewall rule matches both API paths. Record staging mobile search and image timings in the same region planned for launch.

## Google sign-in

In the Google Cloud OAuth web client, add
`https://wrqxbjfcsosggliphnze.supabase.co/auth/v1/callback` under **Authorized redirect URIs**.

Enable Google under **Authentication → Sign In / Providers** in the WORT Supabase project.
Enter the Google web client ID and the client secret there. Add
`http://127.0.0.1:4182/auth/callback` to Supabase **Authentication → URL Configuration → Redirect URLs**.
If previewing on port 4183, add `http://127.0.0.1:4183/auth/callback` as well. When deploying,
add the production origin with the same `/auth/callback` path and set the Site URL to the production origin.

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

Open **WORT → SQL Editor** in Supabase, paste [`supabase/analytics_report.sql`](../supabase/analytics_report.sql), then click **Run**. The four queries provide:

- Opted-in unique browsers, visits, average active seconds per visit, successful sign-ins, and distinct signed-in members.
- Sign-ins and distinct members by approximate country. VPNs and proxies can affect the location. Missing locations appear as `Unknown`.
- Active time and sign-in counts grouped by pseudonymous member. Browser totals also include activity before sign-in.
- Active time grouped by pseudonymous browser. Different browsers, cleared storage, and opting out and back in can produce different visitor identifiers.

Analytics starts after the visitor selects **Analytics preferences → Share usage analytics** on the sign-in screen or in the footer. The browser must be visible and focused, with activity in the last minute, for time to accrue. A tab resumes the same visit across reloads and a Google sign-in redirect, and starts a new visit after 30 minutes of inactivity. Successful sign-ins deduplicate against a verified Supabase session. Restoring or refreshing an existing session does not count as a new login.

Reports cover 90 days and contain no email addresses, raw IP addresses, exact locations, or browsed URLs. The analytics tables are private. Old rows are removed in batches on ingestion. If collection is paused for an extended period, the database owner can run a scheduled cleanup of expired rows. Turning off the browser preference stops future collection from that browser. Keep row-level reports inside the owner dashboard.

For a production smoke test, open the canonical Vercel URL in a fresh browser. Verify the network shows no `/api/analytics` requests before opt-in, then opt in, record foreground activity, complete Google sign-in and refresh. Check that the same browser appears, active seconds increase, one sign-in is recorded, and the country is the expected approximate result. Verify that opting out stops new requests. Direct requests to Render's analytics endpoint without the proxy credential should return 403 when the writer is enabled.

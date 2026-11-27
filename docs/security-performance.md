# Pre-deployment review · November 21, 2026

The member catalog passed local release testing. Use a private staging deployment to verify real Google sign-in, the Vercel-to-Render hop, edge enforcement and mobile performance before opening the site.

## Security findings and fixes

| Finding | Change and verification |
| --- | --- |
| The previous localhost preview returned catalog records to a signed-out request despite the login screen. | The browser sends its member access token to same-origin catalog routes. Render checks its independent proxy credential and verifies the member with Supabase before touching the cache or database. The integrated server verifies the member directly. The same signed-out request returned 401 after the preview restart. Health returned 200. |
| Two accounts sharing a browser could see the same saved fragrances, review notes and contributor identity. | Personal storage now belongs to the verified account. Account-switch, sign-out, stale verification and temporary Auth failure tests passed. Older records with no owner remain unassigned on the device. Anyone with access to the browser profile's storage can still inspect local data. |
| Long searches could share a cache key despite producing different exact-match rankings. | Cache keys now include the full bounded query sent to SQL. A regression test covers this case. |

The backend limits catalog database work to four distinct in-flight lookups per process, coalesces matching requests, caps cached payloads at 8 MiB total, and uses a restricted database role with a 2.5-second SQL statement timeout. Auth verification has its own time, concurrency, and request budgets. The positive verification cache expires within 15 seconds or at token expiry, whichever comes first. Neither logout nor this cache guarantees immediate revocation of an already-issued access token. The Vercel function bounds the origin response and sends `no-store` for catalog results. In-process limits cannot enforce one traffic budget across multiple instances.

Live read-only Supabase metadata confirmed owner-only profile read, insert, and update policies and no anonymous profile column grants. The public build contained no catalog CSV, database URI, recognizable private key, Google client secret, or source map in the checks performed. The static featured collection of 15 originals and 61 alternatives from 11 brands, note metadata and public photos are downloadable. Members can retain records served to them. The offline scraper and image converters have no public request handler. The experimental SQLite score service is restricted to local preview.

## Measured performance

The browser used the production bundle, local PostgreSQL with 1,557 originals and 2,749 dupe listings, and a synthetic identity. All reported bottle measurements used local 640-pixel images. Mobile used Chrome viewport emulation on the same computer. Network latency to deployed services, physical phone performance, CDN caching, and competing users are outside these measurements.

| Fresh browser context, median of three | Desktop | Mobile |
| --- | ---: | ---: |
| Navigation to visible, decoded Aventus original photo | 887 ms | 883 ms |
| Navigation to visible, decoded first dupe photo | 927 ms | 922 ms |
| Search input to visible result, including debounce and browser polling | 310 ms | 308 ms |

Same-context repeat medians for original and dupe photos were 79 and 111 ms on desktop, and 70 and 103 ms on mobile. The test scrolls each photo into view. Playwright routing disables the HTTP cache in this harness. Repeat timings include warm application and server state. The separate search typing check issued one request while entering “Creed Aventus” at 75 ms per character.

| Database function, 20 sequential local reads per query | Median | p95 |
| --- | ---: | ---: |
| Browse originals | 0.22 ms | 0.75 ms |
| Name prefix (`Cr Av`) | 0.15 ms | 0.25 ms |
| Two notes (bergamot and vanilla) | 5.07 ms | 6.65 ms |
| Aventus listings | 0.35 ms | 0.82 ms |

The note picker now uses 72-pixel thumbnails. The seven files used for the “wood” comparison fell from 263,406 to 7,162 bytes combined. The signed-out page also defers the featured catalog. Its JavaScript entry fell from 143,533 to 128,606 bytes gzipped. Signed-in users still download the catalog code. Listings outside the prepared photo collection can still depend on retailer CDNs.

## Verification and release gates

- The standard suite covered 63 JavaScript tests, 14 Python catalog tests and 34 passing browser checks. Two mobile runs skipped a desktop-only resize test. Two additional browser timing tests passed. The catalog integrity check and production build passed. The locked npm dependency audit returned zero known advisories.
- Use `npm run test:e2e` for functional browser checks and `npm run test:e2e -- --config=playwright.perf.config.mjs` for browser timings. Use `node --env-file=.local-data/dube-local-test.env scripts/measure-catalog.mjs` for SQL timings. The suite uses synthetic Auth only inside its loopback harness.
- Keep the Google OAuth secret in the Supabase provider configuration. After rotating a secret, confirm a real staging login with the replacement and disable the retired secret.
- Configure an edge rate limit covering `/api/catalog` and its descendants and enable usage alerts for the hosting plan. Verify real domain sign-in, signed-out 401, direct-origin 403, successful signed-in search, cache headers, and normal mobile timings on staging. No volumetric or hosted capacity test was performed. [Deployment steps](deployment.md)
- Include the reviewed application, migration and media files in the Git revision used by hosting. Local credentials, private imports and QA artifacts stay outside the release.

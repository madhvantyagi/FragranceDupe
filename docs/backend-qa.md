# Dube backend and frontend verification

The production build ran on `127.0.0.1:4182` against live Supabase. Node verified TLS using the project's Supabase CA. The published catalog had 1,557 original records and 2,749 source-backed listings. All published listings had a photo URL, and 556 had a retailer rating and count. Browser checks sampled actual photos and tested the fallback for unavailable images.

## Browser and runtime results

- 31 Vitest tests and 15 Chrome end-to-end tests passed.
- The browser suite exercised 1,440, 390, and 320 CSS-pixel viewports. It covered the home search, header search, paginated browse results, linked dupes, images, review counts, source links, search round-trips, and recovery after a request failure.
- A compact mobile rating rule initially hid the review counts. The revised detail cards passed the count visibility check on both mobile widths.
- Aventus displayed 17 listings from 13 brands. Montagne contributed three distinct sprays. Oakcha and Scentra each contributed two formats.
- The local API-only server returned 403 for direct requests without the proxy token, 405 for writes, and 400 for invalid paging and single-letter queries. A bounded run of cached requests reached the rate limit and returned 429. Process health still returned 200.
- `npm audit` reported zero known dependency vulnerabilities at the time of the check. The compiled browser assets contained neither the database variable name nor a Postgres connection URI.

## Measured search times

| Check | Measured result |
| --- | ---: |
| Chrome search input to visible result, including debounce | 201–245 ms across the three viewports |
| First API search on a fresh backend process with live TLS | 220 ms |
| Cached localhost API lookup, p95 of 30 requests | 0.8 ms |
| First-page browse on 101,205 synthetic original rows, before the browse index | 22.51 ms of local SQL execution |
| First-page browse on the same fixture with the ordered index | 0.08 ms of local SQL execution |
| Selective prefix search on the same fixture with the GIN index | 0.36 ms of local SQL execution |

The SQL fixture duplicated the catalog's search documents to test index behavior. Hosted timings depend on the deployment region, database load, and cache hits. The test used the local backend with live Supabase. The included Vercel and Render configurations still need a hosted deployment for public-domain testing.

import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { parseNoteQuery } from './note-query.mjs';
import { bearerToken, createSessionVerifier, requireSessionConfiguration } from './session.mjs';

const PATH = '/api/catalog/originals';
const PAGE_SIZE = 24;
const MAX_OFFSET = 10_000;
const FRESH_MS = 60_000;
const STALE_MS = 900_000;
const MAX_CACHE_BYTES = 8 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 256 * 1024;
const UNAVAILABLE = { status: 503, value: { error: 'catalog_unavailable' } };

export function catalogPool(connectionString = process.env.DUBE_DATABASE_URL) {
  if (!connectionString) return null;
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('DUBE_DATABASE_URL must be a Postgres connection URI.');
  }
  if (!['postgresql:', 'postgres:'].includes(url.protocol)) {
    throw new Error('DUBE_DATABASE_URL must be a Postgres connection URI.');
  }
  const localHost = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname);
  const configuredHost = url.searchParams.get('host');
  if (configuredHost && (!localHost || !configuredHost.startsWith('/'))) {
    throw new Error('Use the URI hostname to configure the remote Postgres server.');
  }
  const caFile = process.env.DUBE_DB_CA_FILE || url.searchParams.get('sslrootcert');
  // pg-connection-string can override the SSL object when these URI options are present.
  for (const name of [...url.searchParams.keys()]) {
    if (name.startsWith('ssl') || name === 'uselibpqcompat') url.searchParams.delete(name);
  }
  const ca = localHost ? undefined : process.env.DUBE_DB_CA_PEM || (caFile && readFileSync(caFile, 'utf8'));
  const ssl = localHost ? false : { rejectUnauthorized: true, ...(ca ? { ca } : {}) };
  const pool = new pg.Pool({
    connectionString: url.toString(),
    ssl,
    max: 4,
    connectionTimeoutMillis: 2500,
    idleTimeoutMillis: 20_000,
    query_timeout: 3500,
    onConnect: async client => {
      const { rows } = await client.query(`
        select pg_has_role(current_user, 'dube_site_reader', 'USAGE')
          and not has_schema_privilege(current_user, 'dube_catalog', 'USAGE')
          and not has_schema_privilege(current_user, 'dube_site', 'CREATE')
          and not (rolsuper or rolcreatedb or rolcreaterole or rolbypassrls or rolreplication) as allowed
        from pg_catalog.pg_roles where rolname = current_user
      `);
      if (!rows[0]?.allowed) throw new Error('The connection must use the restricted Dube site role.');
      await client.query("set statement_timeout = '2500ms'; set lock_timeout = '750ms'; set default_transaction_read_only = on");
    },
  });
  pool.on('error', () => console.error('Catalog database connection dropped.'));
  return pool;
}

function send(res, status, body, options = {}) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    ...(options.stale ? { 'X-Catalog-Stale': '1' } : {}),
    ...options.headers,
  });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function page(items, offset) {
  return {
    items: items.slice(0, PAGE_SIZE),
    nextOffset: items.length > PAGE_SIZE && offset + PAGE_SIZE <= MAX_OFFSET ? offset + PAGE_SIZE : null,
  };
}

function peerAddress(address) {
  const value = address?.toLowerCase() ?? '';
  const mapped = value.startsWith('::ffff:') ? value.slice(7) : value;
  return isIP(mapped) === 4 ? mapped : value;
}

function clientAddress(req, trustedProxy, viaCatalogProxy) {
  const peer = peerAddress(req.socket?.remoteAddress);
  const proxied = req.headers?.['x-dube-client-ip'];
  if (viaCatalogProxy && typeof proxied === 'string' && isIP(proxied) !== 0) return peerAddress(proxied);
  const value = req.headers?.['x-real-ip'];
  if (peer && trustedProxy.includes(peer) && typeof value === 'string' && isIP(value) !== 0) {
    return peerAddress(value);
  }
  return peer || 'unknown';
}

function consume(bucket, now, burst, perSecond) {
  bucket.remaining = Math.min(burst, bucket.remaining + Math.max(0, now - bucket.updated) * perSecond / 1000);
  bucket.updated = now;
  if (bucket.remaining < 1) return false;
  bucket.remaining -= 1;
  return true;
}

export function clientLimiter(now, burst, rate) {
  const clients = new Map();
  let lastCleanup = now();
  return address => {
    const time = now();
    if (time - lastCleanup >= 30_000) {
      for (const [key, bucket] of clients) if (time - bucket.updated >= 90_000) clients.delete(key);
      lastCleanup = time;
    }
    let bucket = clients.get(address);
    if (!bucket) {
      if (clients.size >= 8192) return false;
      bucket = { remaining: burst, updated: time };
      clients.set(address, bucket);
    }
    return consume(bucket, time, burst, rate);
  };
}

async function lookup(pool, id, query, notes, offset) {
  if (notes.length) {
    const result = await pool.query(
      `select (to_jsonb(r) - 'ordinality') || jsonb_build_object(
          'top_notes', d.top_notes, 'heart_notes', d.heart_notes,
          'base_notes', d.base_notes, 'unranked_notes', d.unranked_notes) as item
       from dube_site.search_dupes_by_notes($1, $2, $3) with ordinality r
       join dube_site.dupes d using (listing_id)
       order by r.ordinality`,
      [notes, offset, PAGE_SIZE + 1],
    );
    const { items, nextOffset } = page(result.rows.map(row => row.item), offset);
    return { status: 200, value: { dupes: items, nextOffset } };
  }
  if (!id) {
    const result = await pool.query(
      'select to_jsonb(r) as item from dube_site.search_originals($1, $2, $3) r',
      [query, offset, PAGE_SIZE + 1],
    );
    const { items, nextOffset } = page(result.rows.map(row => row.item), offset);
    return { status: 200, value: { originals: items, nextOffset } };
  }
  const { rows } = await pool.query(
    `select jsonb_build_object('id', o.id, 'house', o.house, 'name', o.name, 'concentration', o.concentration,
              'dupe_count', o.dupe_count, 'dupe_brand_count', o.dupe_brand_count,
              'image_url', photo.image_url, 'image_source_url', photo.image_source_url,
              'edition_unspecified_count', cardinality(uncertain.listing_ids)) as original, (
       select coalesce(jsonb_agg((to_jsonb(d) - 'original_id') || jsonb_build_object(
         'original_edition_unspecified', d.listing_id = any(uncertain.listing_ids))), '[]'::jsonb)
       from dube_site.list_dupes(o.id, $2, $3) d
     ) as dupes
     from dube_site.originals o
     left join dube_site.original_photos photo using (id)
     cross join lateral (
       select array(
         select unnest(a.unspecified_listing_ids)
         from dube_site.original_aliases a where a.canonical_id = o.id
       ) as listing_ids
     ) uncertain
     where o.id = coalesce(
       (select canonical_id from dube_site.original_aliases where alias_id = $1), $1
     )`,
    [id, offset, PAGE_SIZE + 1],
  );
  if (!rows.length) return { status: 404, value: { error: 'original_not_found' } };
  const { original, dupes } = rows[0];
  const { items, nextOffset } = page(dupes, offset);
  return { status: 200, value: { original, dupes: items, nextOffset } };
}

export function createCatalog(pool = catalogPool(), {
  now = Date.now,
  clientBurst = 36,
  clientRate = 3,
  maxInflight = 4,
  trustedProxy = [],
  publicOrigin,
  proxySecret,
  onError = () => {},
  verifySession = createSessionVerifier(),
} = {}) {
  if (proxySecret != null && !/^[A-Za-z0-9_-]{32,128}$/.test(proxySecret)) {
    throw new Error('DUBE_PROXY_SECRET must be a randomly generated base64url token of at least 32 characters.');
  }
  const requiredToken = proxySecret ? createHash('sha256').update(proxySecret).digest() : null;
  const allowClient = clientLimiter(now, clientBurst, clientRate);
  const databaseBudget = { remaining: 20, updated: now() };
  const cache = new Map();
  const inflight = new Map();
  let cacheBytes = 0;
  let retryAt = 0;
  const proxyAddresses = trustedProxy.map(peerAddress);
  const retry = { headers: { 'Retry-After': '5' } };

  function save(key, result) {
    const body = JSON.stringify(result.value);
    const bytes = Buffer.byteLength(body);
    if (bytes > MAX_RESPONSE_BYTES) return { status: 503, body: JSON.stringify(UNAVAILABLE.value) };
    const entry = { status: result.status, body, bytes, time: now() };
    cacheBytes -= cache.get(key)?.bytes ?? 0;
    cache.delete(key);
    cache.set(key, entry);
    cacheBytes += bytes;
    while (cache.size > 512 || cacheBytes > MAX_CACHE_BYTES) {
      const first = cache.keys().next().value;
      cacheBytes -= cache.get(first).bytes;
      cache.delete(first);
    }
    return entry;
  }

  return async (req, res, next) => {
    const raw = req.url || '';
    const path = raw.split('?')[0];
    if (path !== PATH && !path.startsWith(PATH + '/')) return next();
    const headers = req.headers ?? {};
    if (requiredToken) {
      const authorization = typeof headers.authorization === 'string'
        ? /^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(headers.authorization) : null;
      if (!authorization || !timingSafeEqual(requiredToken, createHash('sha256').update(authorization[1]).digest())) {
        return send(res, 403, { error: 'proxy_required' });
      }
    }
    if (!allowClient(clientAddress(req, proxyAddresses, Boolean(requiredToken)))) {
      return send(res, 429, { error: 'rate_limit' }, { headers: { 'Retry-After': '1' } });
    }
    if (headers['sec-fetch-site'] === 'cross-site' || (publicOrigin && headers.origin && headers.origin !== publicOrigin)) {
      return send(res, 403, { error: 'origin_not_allowed' });
    }
    if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' }, { headers: { Allow: 'GET' } });
    if (headers['transfer-encoding'] || (headers['content-length'] && headers['content-length'] !== '0')) {
      return send(res, 400, { error: 'request_body_not_allowed' }, { headers: { Connection: 'close' } });
    }
    if (raw.length > 1800) return send(res, 414, { error: 'url_too_long' });
    if (!pool) return send(res, 404, { error: 'catalog_disabled' });

    const params = new URL(raw, 'http://localhost').searchParams;
    const offsetParam = params.get('offset') ?? '0';
    const offset = Number(offsetParam);
    const query = (params.get('q') ?? '').trim().replace(/\s+/g, ' ');
    const id = path === PATH ? '' : path.slice(PATH.length + 1);
    const notes = parseNoteQuery(params);
    if (!/^\d{1,5}$/.test(offsetParam) || offset > MAX_OFFSET || query.length > 160 || query.includes('\0')) {
      return send(res, 400, { error: 'invalid_paging_or_search' });
    }
    if (path !== PATH && (id.length > 96 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))) {
      return send(res, 404, { error: 'original_not_found' });
    }
    if (!notes || (notes.length && (id || query))) {
      return send(res, 400, { error: 'invalid_note_search' });
    }

    const label = id ? '' : query.normalize('NFKD').toLowerCase()
      .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').slice(0, 12).join(' ');
    if (/^\p{L}$/u.test(label)) return send(res, 400, { error: 'query_too_short' });
    const token = bearerToken(requiredToken ? headers['x-dube-user-token'] : headers.authorization);
    if (!token) return send(res, 401, { error: 'authentication_required' });
    let session;
    try { session = await verifySession(token); } catch { session = 'unavailable'; }
    if (session === 'invalid') return send(res, 401, { error: 'authentication_required' });
    if (session !== 'ok') return send(res, 503, { error: 'authentication_unavailable' }, retry);
    // Keep the complete query: SQL also uses its full normalized label for ranking.
    const key = JSON.stringify([id, id ? '' : query, notes, offset]);
    const time = now();
    const old = cache.get(key);
    if (old && time - old.time < (old.status === 200 ? FRESH_MS : 20_000)) {
      cache.delete(key);
      cache.set(key, old);
      return send(res, old.status, old.body);
    }
    const temporarilyUnavailable = () => (
      old?.status === 200 && now() - old.time < STALE_MS
        ? send(res, 200, old.body, { stale: true })
        : send(res, UNAVAILABLE.status, UNAVAILABLE.value, retry)
    );
    let flight = inflight.get(key);
    if (!flight) {
      if (retryAt > time || inflight.size >= maxInflight || !consume(databaseBudget, time, 20, 12)) {
        return temporarilyUnavailable();
      }
      flight = {
        waiters: 0,
        work: lookup(pool, id, query, notes, offset)
          .then(result => save(key, result))
          .catch(error => {
            retryAt = now() + 5000;
            onError(error);
            return null;
          })
          .finally(() => inflight.delete(key)),
      };
      inflight.set(key, flight);
    }
    if (flight.waiters >= 32) return temporarilyUnavailable();
    flight.waiters += 1;
    const result = await flight.work;
    if (!result || result.status === 503) return temporarilyUnavailable();
    return send(res, result.status, result.body);
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const apiOnly = process.env.DUBE_API_ONLY === '1';
  if (apiOnly || process.env.NODE_ENV === 'production') requireSessionConfiguration();
  if (apiOnly && (!process.env.DUBE_DATABASE_URL || !process.env.DUBE_PROXY_SECRET)) {
    throw new Error('API-only mode requires DUBE_DATABASE_URL and DUBE_PROXY_SECRET.');
  }
  const pool = catalogPool();
  const handle = createCatalog(pool, { proxySecret: process.env.DUBE_PROXY_SECRET });
  const server = createServer({ maxHeaderSize: 8192, headersTimeout: 10_000, requestTimeout: 15_000, keepAliveTimeout: 5000 },
    (req, res) => void handle(req, res, () => send(res, 404, { error: 'not_found' })));
  server.maxConnections = 256;
  server.maxRequestsPerSocket = 200;
  server.listen(Number(process.env.PORT || 4176), process.env.HOST || '127.0.0.1');
  process.once('SIGTERM', () => server.close(() => void pool?.end()));
}

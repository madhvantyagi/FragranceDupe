import { expect, it, vi } from 'vitest';
import { catalogPool, createCatalog as realCreateCatalog } from '../server/catalog.mjs';

const token = 'aaa.bbb.ccc';
const createCatalog = (pool, options = {}) => realCreateCatalog(pool, { verifySession: async () => 'ok', ...options });

async function request(handler, url, method = 'GET') {
  let status, body;
  await handler({ url, method, headers: { authorization: `Bearer ${token}` } }, {
    writeHead(code) { status = code; },
    end(json) { body = JSON.parse(json); },
  }, () => { throw new Error('Unexpected route'); });
  return { status, body };
}

it('requires a verified session before returning cached data or querying the database', async () => {
  const pool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
  const verifySession = vi.fn().mockResolvedValueOnce('ok').mockResolvedValueOnce('invalid').mockResolvedValueOnce('unavailable');
  const handler = realCreateCatalog(pool, { verifySession });
  const call = async authorization => {
    let status;
    await handler({ url: '/api/catalog/originals', method: 'GET', headers: authorization ? { authorization } : {} }, {
      writeHead(code) { status = code; }, end() {},
    }, () => {});
    return status;
  };
  expect(await call()).toBe(401);
  expect(await call(`Bearer ${token}`)).toBe(200);
  expect(await call(`Bearer ${token}`)).toBe(401);
  expect(await call(`Bearer ${token}`)).toBe(503);
  expect(pool.query).toHaveBeenCalledTimes(1);
});

it('searches by parameters and returns a bounded page of verified original records', async () => {
  const original = { id: 'aventus', house: 'Creed', name: 'Aventus', dupe_count: 17 };
  const pool = { query: vi.fn().mockResolvedValue({ rows: [{ item: original }] }) };
  const response = await request(createCatalog(pool), '/api/catalog/originals?q=Cre%20Ave&offset=24');
  expect(response).toEqual({ status: 200, body: { originals: [original], nextOffset: null } });
  expect(pool.query.mock.calls[0][0]).toContain('dube_site.search_originals($1, $2, $3)');
  expect(pool.query.mock.calls[0][1]).toEqual(['Cre Ave', 24, 25]);
});

it('searches for published dupes containing the selected notes and keeps note pages distinct', async () => {
  const dupe = { listing_id: 12, dupe_name: 'Example perfume', original_id: 'example' };
  const pool = { query: vi.fn().mockResolvedValue({ rows: [{ item: dupe }] }) };
  const handler = createCatalog(pool);
  const response = await request(handler, '/api/catalog/originals?note=Vanilla&note=Bergamot');
  expect(response).toEqual({ status: 200, body: { dupes: [dupe], nextOffset: null } });
  expect(pool.query.mock.calls[0][0]).toContain('dube_site.search_dupes_by_notes($1, $2, $3)');
  expect(pool.query.mock.calls[0][1]).toEqual([['bergamot', 'vanilla'], 0, 25]);
  await request(handler, '/api/catalog/originals?note=bergamot&note=vanilla');
  expect(pool.query).toHaveBeenCalledTimes(1);
  expect((await request(handler, '/api/catalog/originals?note=a&note=b&note=c&note=d')).status).toBe(400);
  expect((await request(handler, '/api/catalog/originals?q=vanilla&note=bergamot')).status).toBe(400);
  expect((await request(handler, '/api/catalog/originals/example?note=bergamot')).status).toBe(400);
  expect(pool.query).toHaveBeenCalledTimes(1);
});

it('coalesces the same lookup and serves the cached page when the database fails', async () => {
  let now = 0;
  let finish;
  const pool = { query: vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockRejectedValue(new Error('database unavailable')) };
  const handler = createCatalog(pool, { now: () => now });
  const path = '/api/catalog/originals?q=Aventus';
  const first = request(handler, path);
  const second = request(handler, path);
  await vi.waitFor(() => expect(pool.query).toHaveBeenCalledTimes(1));
  finish({ rows: [{ item: { id: 'aventus' } }] });
  expect((await first).body).toEqual((await second).body);
  now += 65_000;
  expect((await request(handler, path)).status).toBe(200);
  expect((await request(handler, '/api/catalog/originals?q=Oud')).status).toBe(503);
  expect(pool.query).toHaveBeenCalledTimes(2);
});

it('keeps search results separate when queries differ after the twelfth word', async () => {
  const prefix = 'one two three four five six seven eight nine ten eleven twelve';
  const pool = { query: vi.fn(async (_sql, [query]) => ({ rows: [{ item: { name: query } }] })) };
  const handler = createCatalog(pool);
  const first = await request(handler, `/api/catalog/originals?q=${encodeURIComponent(prefix + ' alpha')}`);
  const second = await request(handler, `/api/catalog/originals?q=${encodeURIComponent(prefix + ' beta')}`);
  expect(first.body.originals[0].name).toBe(prefix + ' alpha');
  expect(second.body.originals[0].name).toBe(prefix + ' beta');
});

it('rejects excess client requests and sheds distinct misses once backend capacity is reached', async () => {
  let finish;
  const pool = { query: vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })) };
  const handler = createCatalog(pool, { now: () => 0, clientBurst: 2, maxInflight: 1 });
  const first = request(handler, '/api/catalog/originals?q=Aventus');
  await vi.waitFor(() => expect(pool.query).toHaveBeenCalledTimes(1));
  expect((await request(handler, '/api/catalog/originals?q=Sauvage')).status).toBe(503);
  expect((await request(handler, '/api/catalog/originals?q=Oud')).status).toBe(429);
  finish({ rows: [] });
  expect((await first).status).toBe(200);
});

it('rejects writes and invalid paging before contacting the database', async () => {
  const pool = { query: vi.fn() };
  const handler = createCatalog(pool);
  expect((await request(handler, '/api/catalog/originals', 'POST')).status).toBe(405);
  expect((await request(handler, '/api/catalog/originals?offset=-1')).status).toBe(400);
  expect(pool.query).not.toHaveBeenCalled();
  expect((await request(createCatalog(null), '/api/catalog/originals')).body.error).toBe('catalog_disabled');
});

it('rejects a search containing a null character before it reaches PostgreSQL', async () => {
  const pool = { query: vi.fn() };
  const result = await request(createCatalog(pool), '/api/catalog/originals?q=rose%00wood');
  expect(result.status).toBe(400);
  expect(pool.query).not.toHaveBeenCalled();
});

it('keeps certificate verification enabled for remote Postgres connections', async () => {
  const pool = catalogPool('postgresql://restricted@db.example.org/postgres?sslmode=no-verify');
  try {
    expect(pool.options.ssl.rejectUnauthorized).toBe(true);
    expect(new URL(pool.options.connectionString).searchParams.has('sslmode')).toBe(false);
  } finally {
    await pool.end();
  }
});

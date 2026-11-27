import { expect, it, vi } from 'vitest';
import proxy from '../api/catalog.js';
import { createCatalog } from '../server/catalog.mjs';

function response() {
  const out = { headers: {} };
  out.setHeader = (key, value) => { out.headers[key.toLowerCase()] = value; };
  out.writeHead = (code, headers) => {
    out.statusCode = code;
    for (const [key, value] of Object.entries(headers)) out.setHeader(key, value);
  };
  out.end = body => { out.body = JSON.parse(body); };
  return out;
}

const shared = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const accessToken = 'aaa.bbb.ccc';

it('rejects a null character in a search without calling the backend', async () => {
  vi.stubEnv('DUBE_BACKEND_ORIGIN', 'https://backend.example.org');
  vi.stubEnv('DUBE_PROXY_SECRET', shared);
  const downstream = vi.fn();
  vi.stubGlobal('fetch', downstream);
  try {
    const res = response();
    await proxy({ method: 'GET', url: '/api/catalog?q=rose%00wood', headers: {} }, res);
    expect(res.statusCode).toBe(400);
    expect(downstream).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

it('permits only the server-to-server credential on a gated backend', async () => {
  const pool = { query: vi.fn().mockResolvedValue({ rows: [] }) };
  const backend = createCatalog(pool, { proxySecret: shared, verifySession: async () => 'ok' });
  const base = { method: 'GET', url: '/api/catalog/originals?q=av', socket: { remoteAddress: '127.0.0.1' } };
  const rejected = response();
  await backend({ ...base, headers: {} }, rejected, () => {});
  expect(rejected.statusCode).toBe(403);
  expect(pool.query).not.toHaveBeenCalled();
  const missingUser = response();
  await backend({ ...base, headers: { authorization: 'Bearer ' + shared } }, missingUser, () => {});
  expect(missingUser.statusCode).toBe(401);
  expect(pool.query).not.toHaveBeenCalled();
  const accepted = response();
  await backend({ ...base, headers: { authorization: 'Bearer ' + shared, 'x-dube-user-token': 'Bearer ' + accessToken } }, accepted, () => {});
  expect(accepted.statusCode).toBe(200);
  expect(accepted.headers['cache-control']).toBe('private, no-store');
});

it('forwards an original lookup to the configured HTTPS backend using only server-side headers', async () => {
  vi.stubEnv('DUBE_BACKEND_ORIGIN', 'https://backend.example.org');
  vi.stubEnv('DUBE_PROXY_SECRET', shared);
  vi.stubEnv('VERCEL', '1');
  const downstream = vi.fn().mockResolvedValue(new Response('{"original":{"id":"aventus"}}', {
    headers: { 'content-type': 'application/json' },
  }));
  vi.stubGlobal('fetch', downstream);
  try {
    const res = response();
    await proxy({
      method: 'GET', url: '/api/catalog?originalId=aventus&offset=24',
      headers: { authorization: 'Bearer ' + accessToken, 'x-dube-user-token': 'attacker value', 'x-vercel-forwarded-for': '198.51.100.10' },
    }, res);
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const [destination, options] = downstream.mock.calls[0];
    expect(String(destination)).toBe('https://backend.example.org/api/catalog/originals/aventus?offset=24');
    expect(options.headers.authorization).toBe('Bearer ' + shared);
    expect(options.headers['x-dube-user-token']).toBe('Bearer ' + accessToken);
    expect(options.headers['x-dube-client-ip']).toBe('198.51.100.10');
    expect(options.redirect).toBe('error');
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

it('rejects signed-out proxy requests without contacting the backend', async () => {
  vi.stubEnv('DUBE_BACKEND_ORIGIN', 'https://backend.example.org');
  vi.stubEnv('DUBE_PROXY_SECRET', shared);
  const downstream = vi.fn();
  vi.stubGlobal('fetch', downstream);
  try {
    const res = response();
    await proxy({ method: 'GET', url: '/api/catalog', headers: {} }, res);
    expect(res.statusCode).toBe(401);
    expect(downstream).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
});

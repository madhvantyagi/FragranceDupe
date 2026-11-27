import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAnalytics } from '../server/analytics.mjs';
import proxy from '../api/analytics.js';
import { foregroundElapsed } from '../src/analytics';

const secret = 'proxy-testing-only-00000000000000000000';
const visit = '2ba72bb3-8cdb-472f-a638-1be9b94073f4';
const visitor = '2ba72bb3-8cdb-472f-a638-1be9b94073f5';
const sub = '2ba72bb3-8cdb-472f-a638-1be9b94073f6';
const session = '2ba72bb3-8cdb-472f-a638-1be9b94073f7';
const token = `header.${Buffer.from(JSON.stringify({ sub, session_id: session })).toString('base64url')}.signature`;
const event = { visit, visitor, seconds: 12, event: 'visit' };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function backend() {
  const query = vi.fn().mockResolvedValue({ rows: [{ accepted: true }] });
  const release = vi.fn();
  const connect = vi.fn().mockResolvedValue({ query, release });
  const verifySession = vi.fn().mockResolvedValue('ok');
  const handle = createAnalytics({
    pool: { connect }, proxySecret: secret, analyticsSecret: 'analytics-testing-only-000000000000', verifySession,
  });
  async function request(payload = event, extra = {}) {
    const body = Buffer.from(JSON.stringify(payload));
    const req = Object.assign(Readable.from([body]), { method: 'POST', headers: {
      authorization: `Bearer ${secret}`, 'content-type': 'application/json', 'content-length': String(body.length), ...extra,
    } });
    const res = { writeHead: vi.fn(), end: vi.fn() };
    await handle(req, res);
    return res.writeHead.mock.calls[0]?.[0];
  }
  return { request, verifySession, connect, query, release };
}

describe('first-party analytics', () => {
  it('blocks direct Render requests and rejects unsafe payloads before touching storage', async () => {
    const api = backend();
    expect(await api.request(event, { authorization: undefined })).toBe(403);
    expect(await api.request({ ...event, seconds: 7201 })).toBe(400);
    expect(await api.request({ ...event, event: 'login' })).toBe(401);
    expect(api.connect).not.toHaveBeenCalled();
  });

  it('writes pseudonymous visits and only accepts country on a verified login', async () => {
    const api = backend();
    expect(await api.request(event, { 'x-dube-country': 'US' })).toBe(204);
    expect(api.verifySession).not.toHaveBeenCalled();
    const [first, second] = api.query.mock.calls;
    expect(first[0]).toBe('BEGIN READ WRITE');
    expect(second[1]).toEqual([expect.stringMatching(/^[a-f0-9]{64}$/), expect.stringMatching(/^[a-f0-9]{64}$/),
      12, null, null, null, null, null]);
    expect(api.release).toHaveBeenCalledWith(false);
    expect(await api.request({ ...event, event: 'login' }, { 'x-dube-country': 'US', 'x-dube-user-token': `Bearer ${token}` })).toBe(204);
    expect(api.verifySession).toHaveBeenCalledWith(token);
    expect(api.query.mock.calls[4][1]).toEqual([second[1][0], second[1][1], 12, expect.stringMatching(/^[a-f0-9]{64}$/),
      session, sub, 'US', expect.stringMatching(/^[a-f0-9]{64}$/)]);
  });

  it('limits timing to an active foreground interval', () => {
    expect(foregroundElapsed(5000, 10_000, 0, false)).toBe(0);
    expect(foregroundElapsed(58_000, 65_000, 0, true)).toBe(2000);
    expect(foregroundElapsed(1000, 55_000, 1000, true)).toBe(20_000);
  });

  it('keeps the Vercel proxy same-origin and honors privacy signals', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('VERCEL', '1');
    vi.stubEnv('DUBE_BACKEND_ORIGIN', 'https://backend.example');
    vi.stubEnv('DUBE_PROXY_SECRET', secret);
    const upstream = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', upstream);
    function request(headers) {
      return proxy.fetch(new Request('https://site.example/api/analytics', { method: 'POST', body: JSON.stringify(event),
        headers: { host: 'site.example', 'content-type': 'application/json', origin: 'https://site.example', ...headers },
      }));
    }
    expect((await request({ origin: 'https://different.example' })).status).toBe(403);
    expect((await request({ 'sec-gpc': '1' })).status).toBe(204);
    expect(upstream).not.toHaveBeenCalled();
    expect((await request({ 'x-dube-country': 'DE', 'x-vercel-ip-country': 'US', authorization: `Bearer ${token}` })).status).toBe(204);
    expect(upstream.mock.calls[0][1].headers).toEqual({
      'content-type': 'application/json', authorization: `Bearer ${secret}`, 'x-dube-user-token': `Bearer ${token}`, 'x-dube-country': 'US',
    });
  });
});

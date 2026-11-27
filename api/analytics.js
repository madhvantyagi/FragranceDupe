import { isIP } from 'node:net';
import { createHmac } from 'node:crypto';
import { bearerToken, createSessionVerifier } from '../server/session.mjs';
import { parseAnalytics, verifiedAuthIds, writeAnalytics } from '../server/analytics-event.mjs';
import { catalogPool } from '../server/catalog.mjs';
import { clientLimiter } from '../server/rate-limit.mjs';

const MAX_BODY = 256;
const allowClient = clientLimiter(Date.now, 15, 0.5);
let sessionVerifier;
let pool;
const response = (status, headers) => new Response(null, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export default {
  async fetch(request) {
    if (request.method !== 'POST') return response(405, { Allow: 'POST' });
    const headers = request.headers;
    if (headers.get('origin') !== `https://${headers.get('host')}` || headers.get('sec-fetch-site') === 'cross-site') {
      return response(403);
    }
    if (headers.get('sec-gpc') === '1' || headers.get('dnt') === '1') return response(204);
    if (headers.get('content-type') !== 'application/json' || !request.body) return response(400);
    const signingKey = process.env.DUBE_ANALYTICS_SECRET;
    const key = process.env.DUBE_SUPABASE_PUBLISHABLE_KEY;
    if (!process.env.DUBE_ANALYTICS_DATABASE_URL || !process.env.DUBE_DB_CA_PEM
      || !/^[A-Za-z0-9_-]{32,128}$/.test(signingKey ?? '')
      || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key ?? '') || process.env.VERCEL_ENV !== 'production') {
      return response(503);
    }
    const ip = headers.get('x-vercel-forwarded-for');
    if (!allowClient(process.env.VERCEL === '1' && ip && isIP(ip) ? ip : 'unknown')) {
      return response(429, { 'Retry-After': '5' });
    }
    try {
      const auth = headers.get('authorization');
      const token = bearerToken(auth);
      if (auth && !token) return response(401);
      const reader = request.body.getReader();
      const parts = [];
      let bytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_BODY) { await reader.cancel(); return response(413); }
        parts.push(value);
      }
      const event = parseAnalytics(Buffer.concat(parts).toString('utf8'));
      if (!event) return response(400);
      const login = event.event === 'login';
      if (login && !token) return response(401);
      let member = null;
      if (token) {
        const verify = sessionVerifier ??= createSessionVerifier({ key });
        const verified = await verify(token);
        if (verified !== 'ok') return response(verified === 'unavailable' ? 503 : 401);
        member = verifiedAuthIds(token);
        if (!member) return response(401);
      }
      const country = headers.get('x-vercel-ip-country');
      const pseudonym = (kind, id) => createHmac('sha256', signingKey).update(`${kind}:${id}`).digest('hex');
      pool ??= catalogPool(process.env.DUBE_ANALYTICS_DATABASE_URL, { max: 1, idleTimeoutMillis: 4000 });
      const accepted = await writeAnalytics(pool, [
        pseudonym('visit', event.visit), pseudonym('visitor', event.visitor), event.seconds,
        member ? pseudonym('member', member.sub) : null, login ? member.session : null, login ? member.sub : null,
        login && process.env.VERCEL === '1' && /^[A-Z]{2}$/.test(country ?? '') ? country : null,
        login ? pseudonym('login', member.session) : null,
      ]);
      return response(accepted ? 204 : 409);
    } catch { return response(503); }
  },
};

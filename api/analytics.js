import { isIP } from 'node:net';
import { createHmac } from 'node:crypto';
import { bearerToken, createSessionVerifier } from '../server/session.mjs';
import { parseAnalytics, verifiedAuthIds } from '../server/analytics-event.mjs';
import { clientLimiter } from '../server/rate-limit.mjs';

const MAX_BODY = 256;
const PROJECT = 'https://wrqxbjfcsosggliphnze.supabase.co';
const allowClient = clientLimiter(Date.now, 15, 0.5);
let sessionVerifier;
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
    const ingestSecret = process.env.DUBE_ANALYTICS_INGEST_SECRET;
    const signingKey = process.env.DUBE_ANALYTICS_SECRET;
    const key = process.env.DUBE_SUPABASE_PUBLISHABLE_KEY;
    if (!/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(ingestSecret ?? '')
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
      const result = await fetch(`${PROJECT}/rest/v1/rpc/dube_ingest_analytics`, {
        method: 'POST', headers: { apikey: key, 'content-type': 'application/json' },
        body: JSON.stringify({
          p_secret: ingestSecret, p_visit_key: pseudonym('visit', event.visit),
          p_visitor_key: pseudonym('visitor', event.visitor), p_active_seconds: event.seconds,
          p_member_key: member ? pseudonym('member', member.sub) : null,
          p_auth_session_id: login ? member.session : null, p_auth_user_id: login ? member.sub : null,
          p_country: login && process.env.VERCEL === '1' && /^[A-Z]{2}$/.test(country ?? '') ? country : null,
          p_login_key: login ? pseudonym('login', member.session) : null,
        }),
        redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      if (!result.ok) {
        await result.body?.cancel();
        return response(result.status === 429 ? 429 : 503);
      }
      return response(await result.json() === true ? 204 : 409);
    } catch { return response(503); }
  },
};

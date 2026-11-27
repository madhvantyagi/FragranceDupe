import { isIP } from 'node:net';
import { bearerToken } from '../server/session.mjs';

const MAX_BODY = 256;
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
    const backend = process.env.DUBE_BACKEND_ORIGIN;
    const secret = process.env.DUBE_PROXY_SECRET;
    if (!backend || !/^[A-Za-z0-9_-]{32,128}$/.test(secret ?? '') || process.env.VERCEL_ENV !== 'production') {
      return response(503);
    }
    try {
      const origin = new URL(backend);
      if (origin.protocol !== 'https:' || origin.origin !== backend) return response(503);
      const auth = headers.get('authorization');
      if (auth && !bearerToken(auth)) return response(401);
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
      const forwarded = { 'content-type': 'application/json', authorization: `Bearer ${secret}` };
      if (auth) forwarded['x-dube-user-token'] = auth;
      const ip = headers.get('x-vercel-forwarded-for');
      const country = headers.get('x-vercel-ip-country');
      if (process.env.VERCEL === '1') {
        if (ip && isIP(ip)) forwarded['x-dube-client-ip'] = ip;
        if (country && /^[A-Z]{2}$/.test(country)) forwarded['x-dube-country'] = country;
      }
      const result = await fetch(new URL('/api/analytics', origin), {
        method: 'POST', headers: forwarded, body: Buffer.concat(parts),
        redirect: 'error', signal: AbortSignal.timeout(7500),
      });
      await result.body?.cancel();
      return response([204, 400, 401, 409, 429].includes(result.status) ? result.status : 503);
    } catch { return response(503); }
  },
};

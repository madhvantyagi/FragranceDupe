import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { clientLimiter } from './catalog.mjs';
import { bearerToken } from './session.mjs';

export const MAX_ANALYTICS_BODY = 256;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SECRET = /^[A-Za-z0-9_-]{32,128}$/;

export function parseAnalytics(bytes) {
  try {
    const data = JSON.parse(bytes);
    if (!data || Object.keys(data).length !== 4 || typeof data.visit !== 'string' || !UUID.test(data.visit)
      || typeof data.visitor !== 'string' || !UUID.test(data.visitor)
      || !Number.isInteger(data.seconds) || data.seconds < 0 || data.seconds > 7200
      || (data.event !== 'visit' && data.event !== 'login')) return null;
    return data;
  } catch { return null; }
}

function verifiedAuthIds(token) {
  try {
    const { sub, session_id: session } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return typeof sub === 'string' && UUID.test(sub) && typeof session === 'string' && UUID.test(session)
      ? { sub, session } : null;
  } catch { return null; }
}

export function createAnalytics({ pool, proxySecret, analyticsSecret, verifySession, now = Date.now }) {
  const enabled = pool && SECRET.test(proxySecret ?? '') && SECRET.test(analyticsSecret ?? '');
  const hash = value => createHash('sha256').update(value).digest();
  const expected = enabled && hash(`Bearer ${proxySecret}`);
  const pseudonym = (kind, id) => createHmac('sha256', analyticsSecret).update(`${kind}:${id}`).digest('hex');
  const allowClient = clientLimiter(now, 12, 0.5);
  let inflight = 0;

  return async (req, res) => {
    const send = (status, headers = {}) => {
      res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
      res.end();
    };
    if (!enabled) return send(404);
    const authorization = req.headers.authorization;
    if (typeof authorization !== 'string' || !timingSafeEqual(expected, hash(authorization))) return send(403);
    if (req.method !== 'POST') return send(405, { Allow: 'POST' });
    const ip = req.headers['x-dube-client-ip'];
    if (!allowClient(typeof ip === 'string' && isIP(ip) ? ip : 'unknown') || inflight >= 2) {
      return send(429, { 'Retry-After': '5' });
    }
    const size = Number(req.headers['content-length']);
    if (req.headers['transfer-encoding'] || req.headers['content-type'] !== 'application/json'
      || !Number.isInteger(size) || size < 1 || size > MAX_ANALYTICS_BODY) return send(400);

    inflight++;
    let client;
    let committed = false;
    try {
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > size) return send(400);
        chunks.push(chunk);
      }
      const event = length === size && parseAnalytics(Buffer.concat(chunks).toString('utf8'));
      if (!event) return send(400);
      const login = event.event === 'login';
      const suppliedToken = req.headers['x-dube-user-token'];
      let member = null;
      if (suppliedToken || login) {
        const token = bearerToken(suppliedToken);
        if (!token) return send(401);
        const result = await verifySession(token);
        if (result !== 'ok') return send(result === 'unavailable' ? 503 : 401);
        member = verifiedAuthIds(token);
        if (!member) return send(401);
      }
      const geo = req.headers['x-dube-country'];
      const country = login && typeof geo === 'string' && /^[A-Z]{2}$/.test(geo) ? geo : null;
      client = await pool.connect();
      await client.query('BEGIN READ WRITE');
      const { rows } = await client.query(`select dube_site.record_analytics(
        $1::text, $2::text, $3::integer, $4::text, $5::uuid, $6::uuid, $7::text, $8::text) as accepted`, [
        pseudonym('visit', event.visit), pseudonym('visitor', event.visitor), event.seconds,
        member ? pseudonym('member', member.sub) : null, login ? member.session : null,
        login ? member.sub : null, country, login ? pseudonym('login', member.session) : null,
      ]);
      await client.query('COMMIT');
      committed = true;
      return send(rows[0]?.accepted ? 204 : 409);
    } catch {
      if (!res.destroyed && !res.headersSent) send(503);
    } finally {
      if (client) client.release(!committed);
      inflight--;
    }
  };
}

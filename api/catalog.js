import { isIP } from 'node:net';
import { parseNoteQuery } from '../server/note-query.mjs';
import { bearerToken } from '../server/session.mjs';

const MAX_RESPONSE_BYTES = 256 * 1024;

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function boundedBody(response) {
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString('utf8');
    size += value.byteLength;
    if (size > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error('Catalog response exceeded its limit');
    }
    chunks.push(value);
  }
}

export default async function catalogProxy(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'method_not_allowed' }, { Allow: 'GET' });
  if (req.headers['sec-fetch-site'] === 'cross-site') return send(res, 403, { error: 'origin_not_allowed' });
  if (req.headers['transfer-encoding'] || (req.headers['content-length'] && req.headers['content-length'] !== '0')) {
    return send(res, 400, { error: 'request_body_not_allowed' });
  }
  if (!req.url || req.url.length > 1800) return send(res, 400, { error: 'invalid_request' });
  const unavailable = () => send(res, 503, { error: 'catalog_unavailable' }, { 'Retry-After': '5' });
  const secret = process.env.DUBE_PROXY_SECRET;
  const backend = process.env.DUBE_BACKEND_ORIGIN;
  if (!secret || !/^[A-Za-z0-9_-]{32,128}$/.test(secret) || !backend) return unavailable();

  try {
    const origin = new URL(backend);
    if (origin.protocol !== 'https:' || origin.origin !== backend) return unavailable();
    const request = new URL(req.url, 'http://localhost');
    const id = request.searchParams.get('originalId') ?? req.query?.originalId;
    const offset = request.searchParams.get('offset');
    const query = request.searchParams.get('q');
    const notes = parseNoteQuery(request.searchParams);
    if (id != null && (typeof id !== 'string' || id.length > 96 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))) {
      return send(res, 404, { error: 'original_not_found' });
    }
    if ((offset != null && (!/^\d{1,5}$/.test(offset) || Number(offset) > 10_000)) || (query?.length ?? 0) > 160 || query?.includes('\0')) {
      return send(res, 400, { error: 'invalid_paging_or_search' });
    }
    if (!notes || (notes.length && (id || query?.trim()))) return send(res, 400, { error: 'invalid_note_search' });
    const userToken = bearerToken(req.headers.authorization);
    if (!userToken) return send(res, 401, { error: 'authentication_required' });
    const target = new URL(id ? `/api/catalog/originals/${id}` : '/api/catalog/originals', origin);
    if (offset != null) target.searchParams.set('offset', offset);
    if (!id && query != null) target.searchParams.set('q', query);
    for (const note of notes) target.searchParams.append('note', note);
    const headers = { accept: 'application/json', authorization: `Bearer ${secret}`, 'x-dube-user-token': `Bearer ${userToken}` };
    const address = req.headers['x-vercel-forwarded-for'];
    if (process.env.VERCEL === '1' && typeof address === 'string' && isIP(address)) {
      headers['x-dube-client-ip'] = address;
    }
    const upstream = await fetch(target, { headers, redirect: 'error', signal: AbortSignal.timeout(7500) });
    if (![200, 400, 401, 404, 429].includes(upstream.status) || !upstream.headers.get('content-type')?.includes('application/json')) {
      await upstream.body?.cancel();
      return unavailable();
    }
    const body = await boundedBody(upstream);
    return send(res, upstream.status, body, {
      ...(upstream.status === 200 && upstream.headers.get('x-catalog-stale') === '1' && { 'X-Catalog-Stale': '1' }),
      ...(upstream.status === 429 && { 'Retry-After': '1' }),
    });
  } catch {
    return unavailable();
  }
}

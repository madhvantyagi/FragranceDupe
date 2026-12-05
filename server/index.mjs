import { createReadStream, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { extname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { catalogPool, createCatalog } from './catalog.mjs';
import { createAnalytics } from './analytics.mjs';
import { createSessionVerifier, requireSessionConfiguration } from './session.mjs';

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.txt', 'text/plain; charset=utf-8'],
  ['.svg', 'image/svg+xml'], ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'], ['.avif', 'image/avif'], ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'], ['.woff', 'font/woff'],
]);
const POLICY = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "style-src-attr 'unsafe-inline'",
  "img-src 'self' https: data:", "font-src 'self'", "connect-src 'self' https://wrqxbjfcsosggliphnze.supabase.co",
  "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'", "object-src 'none'",
].join('; ');

function loadAssets(directory) {
  const assets = new Map();
  function scan(folder, route) {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const path = join(folder, entry.name);
      const url = route + '/' + entry.name;
      if (entry.isDirectory()) scan(path, url);
      else if (entry.isFile() && MIME.has(extname(entry.name).toLowerCase())) {
        const contentType = MIME.get(extname(entry.name).toLowerCase());
        const size = statSync(path).size;
        const hashed = /^\/assets\/[^/]+-[a-zA-Z0-9_-]{8}\.(js|css)$/.test(url)
          || /^\/images\/catalog\/[a-f0-9]{24}\.webp$/.test(url)
          || /^\/images\/notes\/[a-f0-9]{20}\.webp$/.test(url);
        assets.set(url, { path, size, contentType, maxAge: hashed ? 31_536_000 : 3600 });
      }
    }
  }
  scan(directory, '');
  const index = assets.get('/index.html');
  if (!index) throw new Error('Build the website before starting the server.');
  assets.set('/', { ...index, maxAge: 0 });
  assets.set('/index.html', { ...index, maxAge: 0 });
  assets.set('/auth/callback', { ...index, maxAge: 0 });
  assets.set('/suggest-a-dupe', { ...index, maxAge: 0 });
  return assets;
}

export function createWebsite({ directory = resolve('dist'), pool = catalogPool(),
  publicOrigin = process.env.DUBE_PUBLIC_ORIGIN, trustedProxy = [], onCatalogError,
  apiOnly = false, proxySecret, verifySession = createSessionVerifier({ allowGuest: true }),
  analyticsSecret = process.env.DUBE_ANALYTICS_SECRET } = {}) {
  if (apiOnly && (!pool || !proxySecret)) {
    throw new Error('API-only mode requires DUBE_DATABASE_URL and DUBE_PROXY_SECRET.');
  }
  const assets = apiOnly ? null : loadAssets(directory);
  const origin = publicOrigin ? new URL(publicOrigin) : null;
  if (origin && (origin.protocol !== 'https:' || origin.origin !== publicOrigin)) {
    throw new Error('DUBE_PUBLIC_ORIGIN must be an HTTPS origin with no trailing slash.');
  }
  if (trustedProxy.some(address => isIP(address) === 0)) {
    throw new Error('DUBE_TRUSTED_PROXIES must contain comma-separated proxy IP addresses.');
  }
  const catalog = createCatalog(pool, { publicOrigin, trustedProxy, proxySecret, onError: onCatalogError, verifySession });
  const analytics = createAnalytics({ pool, proxySecret, analyticsSecret, verifySession });

  return async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', POLICY);
    if (origin) res.setHeader('Strict-Transport-Security', 'max-age=31536000');

    const send = (status, message, headers = {}) => {
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
      res.end(req.method === 'HEAD' ? undefined : message);
    };
    if (!req.url?.startsWith('/') || req.url.length > 2048) return send(400, 'Invalid request');
    if (req.url === '/api/analytics') return analytics(req, res);
    if (req.headers['transfer-encoding'] || (req.headers['content-length'] && req.headers['content-length'] !== '0')) {
      return send(400, 'Request body is not accepted', { Connection: 'close' });
    }
    const path = req.url.split('?')[0];
    if (path.startsWith('/api/')) return catalog(req, res, () => send(404, 'Not found'));
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method not allowed', { Allow: 'GET, HEAD' });
    if (path === '/healthz') return send(200, 'ok');
    if (apiOnly) return send(404, 'Not found');
    let asset;
    try {
      asset = assets.get(decodeURIComponent(path));
    } catch {
      return send(400, 'Invalid path');
    }
    if (!asset) return send(404, 'Not found');
    res.writeHead(200, {
      'Content-Type': asset.contentType,
      'Content-Length': asset.size,
      'Cache-Control': asset.maxAge === 31_536_000 ? 'public, max-age=31536000, immutable'
        : asset.maxAge ? `public, max-age=${asset.maxAge}` : 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    await pipeline(createReadStream(asset.path), res).catch(() => res.destroy());
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const apiOnly = process.env.DUBE_API_ONLY === '1';
  if (apiOnly || process.env.NODE_ENV === 'production') requireSessionConfiguration();
  const pool = catalogPool();
  const address = process.env.HOST || (apiOnly ? '0.0.0.0' : '127.0.0.1');
  const port = Number(process.env.PORT || 4176);
  const trustedProxy = (process.env.DUBE_TRUSTED_PROXIES || '').split(',').map(value => value.trim()).filter(Boolean);
  const website = createWebsite({ pool, trustedProxy, apiOnly, proxySecret: process.env.DUBE_PROXY_SECRET, onCatalogError: error => {
    const code = /^[a-zA-Z0-9_]{1,35}$/.test(error?.code ?? '') ? error.code : 'query_failed';
    console.error('Catalog lookup failed.', code);
  } });
  const server = createServer({
    maxHeaderSize: 8192, headersTimeout: 10_000, requestTimeout: 15_000,
    keepAliveTimeout: 5000, connectionsCheckingInterval: 5000,
  }, (req, res) => void website(req, res).catch(() => {
    if (res.headersSent) res.destroy();
    else { res.writeHead(500, { 'Cache-Control': 'no-store' }); res.end('Unavailable'); }
  }));
  server.maxConnections = 256;
  server.maxRequestsPerSocket = 200;
  server.listen(port, address, () => console.log(`Dube listening on ${address}:${port}`));
  const stop = () => {
    const limit = setTimeout(() => server.closeAllConnections(), 8000).unref();
    server.close(() => { clearTimeout(limit); void pool?.end(); });
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

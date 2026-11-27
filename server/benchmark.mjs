import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import core from '../src/data/products-core.json' with { type: 'json' };
import extra from '../src/data/products-extra.json' with { type: 'json' };
const productIds = new Set([...core, ...extra].map(p => p.id));
const fields = ['quality', 'similarity', 'longevity', 'projection', 'drydown', 'value'];
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const localPeers = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

// This SQLite service is a local preview feature. Production uses the catalog API only.
function isLocalPreview(req) {
  if (!localPeers.has(req.socket?.remoteAddress)) return false;
  try {
    const host = req.headers.host;
    const address = new URL('http://' + host);
    if (address.host !== host || !localHosts.has(address.hostname)) return false;
    if (req.headers['sec-fetch-site'] === 'cross-site') return false;
    return !req.headers.origin || new URL(req.headers.origin).host === address.host;
  } catch { return false; }
}

export function createBenchmark(file = process.env.DUPEBENCH_DB || resolve('.local-data/dupebench.sqlite')) {
  let db;
  function database() {
    if (db) return db;
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    db = new DatabaseSync(file);
    db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS ratings (product TEXT NOT NULL, contributor TEXT NOT NULL, score REAL NOT NULL, PRIMARY KEY(product, contributor))');
    return db;
  }
  return async (req, res, next) => {
    const path = (req.url || '').split('?')[0];
    const prefix = '/api/dupebench/scores';
    if (path !== prefix && !path.startsWith(prefix + '/')) return next();
    const reply = (status, object) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(JSON.stringify(object));
    };
    if (!isLocalPreview(req)) return reply(403, { error: 'Local preview only' });
    try {
      if (req.method === 'GET' && path === prefix) {
        const rows = database().prepare('SELECT product, COUNT(*) AS count, AVG(score) AS overall FROM ratings GROUP BY product').all();
        return reply(200, { products: Object.fromEntries(rows.map(r => [r.product, { count: r.count, overall: r.overall }])) });
      }
      const product = path.slice(prefix.length + 1);
      if (!productIds.has(product)) return reply(404, {});
      if (!['PUT', 'DELETE'].includes(req.method)) return reply(405, {});
      const token = /^Bearer ([0-9a-f-]{36})$/i.exec(req.headers.authorization || '')?.[1];
      if (!token) return reply(401, {});
      const id = createHash('sha256').update(token).digest('hex');
      if (req.method === 'DELETE') {
        database().prepare('DELETE FROM ratings WHERE product=? AND contributor=?').run(product, id);
        return reply(200, { shared: false });
      }
      if (!req.headers['content-type']?.startsWith('application/json')) return reply(415, {});
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 1024) return reply(413, {});
        chunks.push(chunk);
      }
      let scores;
      try { scores = JSON.parse(Buffer.concat(chunks).toString()); } catch { return reply(400, {}); }
      if (!scores || Object.keys(scores).length !== fields.length ||
        !fields.every(key => (key === 'similarity' && scores[key] === null) ||
          (Number.isInteger(scores[key]) && scores[key] >= 1 && scores[key] <= 5))) return reply(400, {});
      const values = fields.map(key => scores[key]).filter(s => s !== null);
      const mean = values.reduce((sum, score) => sum + score, 0) / values.length;
      database().prepare('INSERT INTO ratings VALUES (?, ?, ?) ON CONFLICT(product, contributor) DO UPDATE SET score=excluded.score').run(product, id, mean);
      reply(200, { shared: true });
    } catch {
      reply(503, { error: 'Benchmark unavailable' });
    }
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const handle = createBenchmark();
  createServer((req, res) => handle(req, res, () => { res.writeHead(404); res.end(); }))
    .listen(Number(process.env.PORT || 4175), '127.0.0.1');
}

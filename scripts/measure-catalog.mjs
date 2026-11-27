import { performance } from 'node:perf_hooks';
import { catalogPool } from '../server/catalog.mjs';

// A bounded, sequential check of the same database functions used by the catalog API.
// Run with node --env-file=.local-data/dube-local-test.env scripts/measure-catalog.mjs.
const endpoint = new URL(process.env.DUBE_DATABASE_URL ?? 'about:blank');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)) {
  throw new Error('This measurement requires a local catalog snapshot.');
}
const pool = catalogPool();
const cases = [
  ['Browse originals', 'select * from dube_site.search_originals($1, 0, 25)', ['']],
  ['Name prefix', 'select * from dube_site.search_originals($1, 0, 25)', ['Cr Av']],
  ['Two notes', 'select * from dube_site.search_dupes_by_notes($1, 0, 25)', [['bergamot', 'vanilla']]],
  ['Aventus listings', 'select * from dube_site.list_dupes($1, 0, 25)', ['aventus']],
];
try {
  await pool.query('select 1');
  const report = [];
  for (const [name, sql, params] of cases) {
    const samples = [];
    for (let i = 0; i < 20; i++) {
      const start = performance.now();
      const result = await pool.query(sql, params);
      samples.push(performance.now() - start);
      if (!result.rowCount) throw new Error('Expected rows for ' + name);
    }
    samples.sort((a, b) => a - b);
    report.push({ name, samples: samples.length, median_ms: Number(((samples[9] + samples[10]) / 2).toFixed(2)),
      p95_ms: Number(samples[18].toFixed(2)) });
  }
  console.table(report);
} finally {
  await pool.end();
}

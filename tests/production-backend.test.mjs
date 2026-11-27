import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { expect, it, vi } from 'vitest';
import { createWebsite } from '../server/index.mjs';

async function request(site, url, headers = {}) {
  const chunks = [];
  const res = new Writable({ write(chunk, encoding, done) { chunks.push(chunk); done(); } });
  const received = {};
  res.setHeader = (name, value) => { received[name.toLowerCase()] = value; };
  res.writeHead = (status, values) => {
    res.statusCode = status;
    for (const [name, value] of Object.entries(values)) res.setHeader(name, value);
  };
  await site({ method: 'GET', url, headers, socket: { remoteAddress: '127.0.0.1' } }, res);
  return { status: res.statusCode, headers: received, body: Buffer.concat(chunks).toString() };
}

it('serves the built website and health independently of the catalog database', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'dube-static-'));
  try {
    writeFileSync(join(directory, 'index.html'), '<!doctype html><title>Dube</title>');
    writeFileSync(join(directory, '.env'), 'test private file');
    const pool = { query: vi.fn().mockRejectedValue(new Error('private database failure')) };
    const site = createWebsite({ directory, pool, publicOrigin: 'https://example.org', verifySession: async () => 'ok' });
    const missing = await request(site, '/api/catalog/originals', { authorization: 'Bearer aaa.bbb.ccc' });
    expect(missing.status).toBe(503);
    expect(missing.headers['retry-after']).toBe('5');
    expect(missing.body).not.toContain('private database failure');
    expect((await request(site, '/healthz')).body).toBe('ok');
    const index = await request(site, '/');
    expect(index.status).toBe(200);
    expect(index.body).toContain('<title>Dube</title>');
    expect(index.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(index.headers['strict-transport-security']).toBe('max-age=31536000');
    expect((await request(site, '/.env')).status).toBe(404);
    expect((await request(site, '/api/dupebench/scores')).status).toBe(404);
    expect((await request(site, '/api/catalog/originals', { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect(pool.query).toHaveBeenCalledTimes(1);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it('keeps health available when session verification is unavailable', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'dube-health-'));
  try {
    writeFileSync(join(directory, 'index.html'), '<!doctype html>');
    const pool = { query: vi.fn() };
    const site = createWebsite({ directory, pool, verifySession: async () => 'unavailable' });
    const catalog = await request(site, '/api/catalog/originals', { authorization: 'Bearer aaa.bbb.ccc' });
    expect(catalog.status).toBe(503);
    expect((await request(site, '/healthz')).status).toBe(200);
    expect(pool.query).not.toHaveBeenCalled();
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

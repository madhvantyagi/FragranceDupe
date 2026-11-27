import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { createBenchmark } from '../server/benchmark.mjs';

it('updates or withdraws one contribution per dupe without storing wear notes', async () => {
  const handler = createBenchmark(':memory:');
  const product = 'scentra-no-5-inspired-by-creed-aventus';
  const reader = randomUUID(), secondReader = randomUUID();
  async function request(method, token, scores, headers = {}, remoteAddress = '127.0.0.1') {
    const req = Readable.from(scores ? [Buffer.from(JSON.stringify(scores))] : []);
    req.url = '/api/dupebench/scores' + (method === 'GET' ? '' : '/' + product);
    req.method = method;
    req.headers = { host: '127.0.0.1:4175', authorization: 'Bearer ' + token, 'content-type': 'application/json', ...headers };
    req.socket = { remoteAddress };
    let status, body;
    const res = { writeHead(code) { status = code; }, end(json) { body = JSON.parse(json); } };
    await handler(req, res, () => { throw Error('Unexpected route'); });
    return { status, body };
  }
  const scores = { quality: 3, similarity: null, longevity: 3, projection: 3, drydown: 3, value: 3 };
  expect((await request('PUT', reader, scores, { host: 'preview.example' })).status).toBe(403);
  expect((await request('PUT', reader, scores, { origin: 'https://other.example' })).status).toBe(403);
  expect((await request('GET', undefined, undefined, {}, '192.0.2.1')).status).toBe(403);
  expect((await request('PUT', reader, scores)).status).toBe(200);
  expect((await request('PUT', reader, { ...scores, quality: 5 })).status).toBe(200);
  expect((await request('PUT', secondReader, scores)).status).toBe(200);
  const result = (await request('GET')).body.products[product];
  expect(result.count).toBe(2);
  expect(result.overall).toBeCloseTo(3.2);
  expect((await request('PUT', reader, { ...scores, text: 'private' })).status).toBe(400);
  expect((await request('PUT', reader, { ...scores, quality: 6 })).status).toBe(400);
  expect((await request('DELETE', reader)).body.shared).toBe(false);
  expect((await request('DELETE', reader)).body.shared).toBe(false);
  expect((await request('GET')).body.products[product]).toEqual({ count: 1, overall: 3 });
});

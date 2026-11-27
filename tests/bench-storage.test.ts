import { createClient } from '@supabase/supabase-js';
import { beforeEach, expect, it, vi } from 'vitest';
import { EMPTY_BENCH } from '../src/domain';
import { loadAccountBench, writeAccountEntry } from '../src/bench-storage';

const { fetchApi } = vi.hoisted(() => ({ fetchApi: vi.fn() }));
vi.mock('../src/auth', () => ({
  supabase: createClient('https://example.test', 'publishable', { global: { fetch: fetchApi } }),
}));

const review = {
  productId: 'example',
  scores: { quality: 4, similarity: null, longevity: 3, projection: 5, drydown: 4, value: 5 },
  text: 'Private wear notes', wornHours: '4–6 hours', updatedAt: '2026-11-23T12:00:00.000Z', shared: true,
};
const json = (data: unknown) => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });

beforeEach(() => fetchApi.mockReset());

it('imports account-owned data without overwriting server entries, then reads the server version', async () => {
  fetchApi.mockResolvedValueOnce(new Response(null, { status: 201 })).mockResolvedValueOnce(json([
    { product_id: 'example', kind: 'review', value: { scores: review.scores, text: 'Newer database notes', wornHours: '' }, updated_at: review.updatedAt },
    { product_id: 'example', kind: 'saved', value: null, updated_at: review.updatedAt },
  ]));
  const result = await loadAccountBench('account-a', { ...EMPTY_BENCH, reviews: { example: review }, saved: ['example'], compare: ['example'] });
  const [, write] = fetchApi.mock.calls[0];
  expect(write.headers.get('prefer')).toContain('resolution=ignore-duplicates');
  expect(JSON.parse(write.body)).toMatchObject([
    { user_id: 'account-a', product_id: 'example', kind: 'review', value: { text: review.text }, updated_at: review.updatedAt },
    { user_id: 'account-a', product_id: 'example', kind: 'saved', value: true },
  ]);
  expect(write.body).not.toContain('"shared"');
  expect(new URL(fetchApi.mock.calls[1][0]).searchParams.get('user_id')).toBe('eq.account-a');
  expect(result.reviews.example).toMatchObject({ text: 'Newer database notes', scores: review.scores });
  expect(result.saved).toEqual([]);
});

it('writes just one account entry and records removals so a legacy import cannot restore them', async () => {
  fetchApi.mockResolvedValue(new Response(null, { status: 201 }));
  await writeAccountEntry('account-a', { kind: 'review', productId: review.productId, value: null });
  const [url, request] = fetchApi.mock.calls[0];
  expect(new URL(url).searchParams.get('on_conflict')).toBe('user_id,kind,product_id');
  expect(request.headers.get('prefer')).toContain('resolution=merge-duplicates');
  expect(JSON.parse(request.body)).toMatchObject({ user_id: 'account-a', kind: 'review', product_id: 'example', value: null });
});

it('restores bottle sizes and collection shelves from account data alone', async () => {
  const fragrance = {
    kind: 'original', id: 'example', name: 'Example', house: 'Example House', edition: '', image: '', shelf: 'owned',
  };
  fetchApi.mockResolvedValueOnce(json([
    { product_id: 'example', kind: 'bottle_size', value: 50, updated_at: review.updatedAt },
    { product_id: 'original:example', kind: 'collection', value: fragrance, updated_at: review.updatedAt },
  ]));
  const result = await loadAccountBench('account-a', EMPTY_BENCH);
  expect(result.bottleSizes.example).toBe(50);
  expect(result.collection).toEqual([fragrance]);
  expect(fetchApi).toHaveBeenCalledTimes(1);
});

it('rejects when Supabase could not save the input', async () => {
  fetchApi.mockResolvedValue(new Response(JSON.stringify({ message: 'Database unavailable' }), { status: 503 }));
  await expect(writeAccountEntry('account-a', { kind: 'saved', productId: 'example', value: true })).rejects.toThrow();
});

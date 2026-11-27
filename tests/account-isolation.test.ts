// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EMPTY_BENCH, readBench, updateStoredBench } from '../src/domain';
import { contributeScores } from '../src/benchmark';

beforeEach(() => {
  const entries = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => entries.get(key) ?? null, setItem: (key: string, value: string) => entries.set(key, value), clear: () => entries.clear() });
});
afterEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });

it('keeps each account’s saved items and reviews separate and leaves unowned legacy data untouched', () => {
  const legacy = JSON.stringify({ ...EMPTY_BENCH, saved: ['legacy'] });
  localStorage.setItem('dupebench:v1', legacy);
  const catalog = [{ id: 'a', originalId: 'x' }, { id: 'b', originalId: 'x' }];
  const review = { productId: 'a', scores: { quality: 4, similarity: null, longevity: 3, projection: 5, drydown: 4, value: 5 }, text: 'private', wornHours: '', updatedAt: '2026-11-17T00:00:00.000Z' };
  updateStoredBench(localStorage, catalog, EMPTY_BENCH, state => ({ ...state, saved: ['a'], reviews: { a: review } }), 'account-a');
  expect(readBench(localStorage, catalog, 'account-b').state.saved).toEqual([]);
  expect(readBench(localStorage, catalog, 'account-b').state.reviews).toEqual({});
  updateStoredBench(localStorage, catalog, EMPTY_BENCH, state => ({ ...state, saved: ['b'] }), 'account-b');
  expect(readBench(localStorage, catalog, 'account-a').state.saved).toEqual(['a']);
  expect(readBench(localStorage, catalog, 'account-a').state.reviews.a.text).toBe('private');
  expect(localStorage.getItem('dupebench:v1')).toBe(legacy);
});

it('uses separate contributor identities and never claims a legacy identity for another account', async () => {
  localStorage.setItem('dupefragnance:contributor', 'legacy-token');
  const tokens: string[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    tokens.push((init.headers as Record<string, string>).Authorization);
    return { ok: true, json: async () => ({ shared: true }) };
  });
  const scores = { quality: 3, similarity: null, longevity: 3, projection: 3, drydown: 3, value: 3 };
  await contributeScores('a', scores, 'account-a');
  await contributeScores('a', scores, 'account-b');
  await contributeScores('a', scores, 'account-a');
  expect(tokens[0]).not.toBe('Bearer legacy-token');
  expect(tokens[0]).not.toBe(tokens[1]);
  expect(tokens[0]).toBe(tokens[2]);
  expect(localStorage.getItem('dupefragnance:contributor')).toBe('legacy-token');
});

// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readCatalogBrands, readCatalogTotals, useCatalog } from '../src/catalog-api';

const { getAccessToken, rpc, from } = vi.hoisted(() => ({ getAccessToken: vi.fn(), rpc: vi.fn(), from: vi.fn() }));
vi.mock('../src/auth', () => ({ getAccessToken, supabase: { rpc, from } }));
beforeEach(() => { getAccessToken.mockReset(); getAccessToken.mockResolvedValue('test-session-token'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); rpc.mockReset(); from.mockReset(); });

it('reads exact totals from the two published catalog tables without fetching the rows', async () => {
  const originalCount = vi.fn().mockReturnValue({ abortSignal: vi.fn().mockResolvedValue({ count: 1566, error: null }) });
  const dupeCount = vi.fn().mockReturnValue({ abortSignal: vi.fn().mockResolvedValue({ count: 3038, error: null }) });
  from.mockReturnValueOnce({ select: originalCount }).mockReturnValueOnce({ select: dupeCount });

  await expect(readCatalogTotals(new AbortController().signal)).resolves.toEqual({ originals: 1566, dupes: 3038 });
  expect(from.mock.calls).toEqual([['dube_web_originals'], ['dube_web_dupes']]);
  expect(originalCount).toHaveBeenCalledWith('id', { count: 'exact', head: true });
  expect(dupeCount).toHaveBeenCalledWith('listing_id', { count: 'exact', head: true });
});

it('includes brands beyond the first catalog batch and counts repeated brands once', async () => {
  const firstRange = vi.fn().mockReturnValue({
    abortSignal: vi.fn().mockResolvedValue({
      count: 4, error: null, data: [{ dupe_brand: 'SCENTS' }, { dupe_brand: 'SCENTS' }],
    }),
  });
  from.mockReturnValueOnce({ select: vi.fn().mockReturnValue({ order: vi.fn().mockReturnValue({ range: firstRange }) }) });
  const nextRange = vi.fn().mockReturnValue({
    abortSignal: vi.fn().mockResolvedValue({
      error: null, data: [{ dupe_brand: 'One Bold Chemist' }, { dupe_brand: 'SCENTS' }],
    }),
  });
  from.mockReturnValueOnce({ select: vi.fn().mockReturnValue({ order: vi.fn().mockReturnValue({ range: nextRange }) }) });

  await expect(readCatalogBrands(new AbortController().signal)).resolves.toEqual([
    { name: 'One Bold Chemist', count: 1 }, { name: 'SCENTS', count: 3 },
  ]);
  expect(nextRange).toHaveBeenCalledWith(2, 3);
});

it('sends hosted catalog searches to Supabase without the newer AbortSignal methods', async () => {
  vi.stubEnv('PROD', true);
  vi.stubGlobal('AbortSignal', class {});
  const abortSignal = vi.fn().mockResolvedValue({ data: { dupes: [], nextOffset: null }, error: null, status: 200 });
  rpc.mockReturnValue({ abortSignal });
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const { result } = renderHook(() => useCatalog('/api/catalog/originals?note=Vanilla&note=Bergamot&offset=24'));
  await waitFor(() => expect(result.current.result?.status).toBe('ready'));
  expect(rpc).toHaveBeenCalledWith('dube_read_catalog', {
    p_query: '', p_original_id: null, p_offset: 24, p_notes: ['Vanilla', 'Bergamot'],
  });
  expect(abortSignal).toHaveBeenCalledWith(expect.objectContaining({ aborted: false }));
  expect(fetcher).not.toHaveBeenCalled();
});

it('preserves the hosted catalog not-found state', async () => {
  vi.stubEnv('PROD', true);
  rpc.mockReturnValue({ abortSignal: vi.fn().mockResolvedValue({ data: null, error: null, status: 200 }) });
  const { result } = renderHook(() => useCatalog('/api/catalog/originals/unknown-original'));
  await waitFor(() => expect(result.current.result?.status).toBe('missing'));
  expect(rpc).toHaveBeenCalledWith('dube_read_catalog', {
    p_query: '', p_original_id: 'unknown-original', p_offset: 0, p_notes: [],
  });
});

it('loads photos for the current page of original results without changing their order', async () => {
  vi.stubEnv('PROD', true);
  rpc.mockReturnValue({ abortSignal: vi.fn().mockResolvedValue({
    data: { originals: [{ id: 'second' }, { id: 'first' }], nextOffset: 48 }, error: null,
  }) });
  const filter = vi.fn().mockReturnValue({ abortSignal: vi.fn().mockResolvedValue({
    data: [{ id: 'first', image_url: 'https://example.test/bottle.jpg' }], error: null,
  }) });
  from.mockReturnValue({ select: vi.fn().mockReturnValue({ in: filter }) });

  const { result } = renderHook(() => useCatalog('/api/catalog/originals?offset=24'));
  await waitFor(() => expect(result.current.result?.status).toBe('ready'));
  expect(result.current.result?.data).toEqual({
    originals: [{ id: 'second' }, { id: 'first', image_url: 'https://example.test/bottle.jpg' }],
    nextOffset: 48,
  });
  expect(filter).toHaveBeenCalledWith('id', ['second', 'first']);
});

it('sends the active bearer token to the same-origin catalog', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('{"originals":[]}', { headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetcher);
  const { result } = renderHook(() => useCatalog('/api/catalog/originals?q=Creed'));
  await waitFor(() => expect(result.current.result?.status).toBe('ready'));
  expect(fetcher).toHaveBeenCalledWith('/api/catalog/originals?q=Creed', expect.objectContaining({ headers: { Accept: 'application/json', Authorization: 'Bearer test-session-token' } }));
});

it('does not send a request when the session is unavailable', async () => {
  getAccessToken.mockRejectedValue(new Error('Signed out'));
  const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  const { result } = renderHook(() => useCatalog('/api/catalog/originals?q=Creed'));
  await waitFor(() => expect(result.current.result?.status).toBe('error'));
  expect(fetcher).not.toHaveBeenCalled();
});

it('does not send the token to another origin', async () => {
  const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  const { result } = renderHook(() => useCatalog('https://example.test/api/catalog/originals'));
  await waitFor(() => expect(result.current.result?.status).toBe('error'));
  expect(fetcher).not.toHaveBeenCalled();
  expect(getAccessToken).not.toHaveBeenCalled();
});

it('does not send a stale request after the query changes while the session is loading', async () => {
  let resolveToken!: (token: string) => void;
  getAccessToken.mockImplementationOnce(() => new Promise<string>(resolve => { resolveToken = resolve; }));
  const fetcher = vi.fn().mockResolvedValue(new Response('{}', { headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetcher);
  const hook = renderHook(({ path }) => useCatalog(path), { initialProps: { path: '/api/catalog/originals?q=old' } });
  await waitFor(() => expect(getAccessToken).toHaveBeenCalledTimes(1));
  hook.rerender({ path: '/api/catalog/originals?q=new' });
  resolveToken('test-session-token');
  await waitFor(() => expect(hook.result.current.result?.status).toBe('ready'));
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][0]).toBe('/api/catalog/originals?q=new');
});

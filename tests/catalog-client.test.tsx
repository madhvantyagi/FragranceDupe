// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useCatalog } from '../src/catalog-api';

const { getAccessToken, rpc } = vi.hoisted(() => ({ getAccessToken: vi.fn(), rpc: vi.fn() }));
vi.mock('../src/auth', () => ({ getAccessToken, supabase: { rpc } }));
beforeEach(() => { getAccessToken.mockReset(); getAccessToken.mockResolvedValue('test-session-token'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); rpc.mockReset(); });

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

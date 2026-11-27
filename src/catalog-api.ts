import { useEffect, useState } from 'react';
import { getAccessToken, supabase } from './auth';
import { withRequestTimeout } from './request-timeout';

export interface CatalogOriginal {
  id: string; house: string; name: string; concentration: string | null;
  dupe_count: number; dupe_brand_count: number;
  image_url?: string | null; image_source_url?: string | null;
  edition_unspecified_count?: number;
}
export type CatalogIndex = { originals: CatalogOriginal[]; nextOffset: number | null };
type Result<T> = { path: string; status: 'ready' | 'disabled' | 'missing' | 'error' | 'limited'; data?: T; stale?: boolean };
export const CATALOG_ROOT = '/api/catalog/originals';

export function canSearch(query: string) {
  const trimmed = query.trim();
  return !trimmed || trimmed.length >= 2 || /^\d$/.test(trimmed);
}

export function catalogSearchPath(query: string, offset = 0) {
  return CATALOG_ROOT + '?' + new URLSearchParams({ q: query.trim(), offset: String(offset) });
}

async function readPublishedCatalog<T>(path: string, url: URL, signal: AbortSignal): Promise<Result<T>> {
  const client = supabase;
  if (!client) return { path, status: 'disabled' };
  const offset = url.searchParams.get('offset') ?? '0';
  if (!/^\d{1,5}$/.test(offset) || Number(offset) > 10_000) return { path, status: 'error' };
  const id = url.pathname === CATALOG_ROOT ? null : url.pathname.slice(CATALOG_ROOT.length + 1);
  const { data, error, status } = await withRequestTimeout(requestSignal => client.rpc('dube_read_catalog', {
    p_query: url.searchParams.get('q')?.trim() ?? '',
    p_offset: Number(offset),
    p_original_id: id,
    p_notes: url.searchParams.getAll('note'),
  }).abortSignal(requestSignal), signal);
  if (error) return { path, status: status === 429 ? 'limited' : 'error' };
  return data === null ? { path, status: 'missing' } : { path, status: 'ready', data };
}

export function useCatalog<T>(path: string | null, delay = 0) {
  const [result, setResult] = useState<Result<T>>();
  const [available, setAvailable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (path == null) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const url = new URL(path, window.location.origin);
        if (!path.startsWith('/') || path.startsWith('//') || url.origin !== window.location.origin
          || (url.pathname !== CATALOG_ROOT && !url.pathname.startsWith(CATALOG_ROOT + '/'))) throw new Error('Invalid catalog path');
        if (import.meta.env.PROD && import.meta.env.VITE_DUBE_LOCAL_CATALOG !== '1') {
          const result = await readPublishedCatalog<T>(path, url, controller.signal);
          if (!controller.signal.aborted) {
            if (result.status !== 'disabled') setAvailable(true);
            setResult(result);
          }
          return;
        }
        const token = await getAccessToken();
        if (controller.signal.aborted) return;
        const response = await fetch(path, { signal: controller.signal, redirect: 'error', headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });
        const json = response.headers.get('content-type')?.includes('application/json');
        const body = json ? await response.json() : null;
        if (controller.signal.aborted) return;
        if (!json || body?.error === 'catalog_disabled') {
          setResult({ path, status: 'disabled' });
        } else if (response.ok) {
          setAvailable(true);
          setResult({ path, status: 'ready', data: body, stale: response.headers.get('x-catalog-stale') === '1' });
        } else {
          setAvailable(true);
          setResult({ path, status: response.status === 404 ? 'missing' : response.status === 429 ? 'limited' : 'error' });
        }
      } catch {
        if (!controller.signal.aborted) setResult({ path, status: 'error' });
      }
    }, delay);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [path, delay, attempt]);
  return {
    result: result?.path === path ? result : undefined,
    available,
    retry: () => { setResult(undefined); setAttempt(value => value + 1); },
  };
}

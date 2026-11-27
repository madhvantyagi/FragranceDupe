import { useEffect, useState } from 'react';
import { getAccessToken } from './auth';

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

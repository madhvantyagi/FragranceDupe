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

export async function readCatalogTotals(signal: AbortSignal) {
  const client = supabase;
  if (!client) throw new Error('Catalog totals are unavailable.');
  const [originals, dupes] = await withRequestTimeout(requestSignal => Promise.all([
    client.from('dube_web_originals').select('id', { count: 'exact', head: true }).abortSignal(requestSignal),
    client.from('dube_web_dupes').select('listing_id', { count: 'exact', head: true }).abortSignal(requestSignal),
  ]), signal);
  if (originals.error || dupes.error || originals.count == null || dupes.count == null) {
    throw new Error('Catalog totals are unavailable.');
  }
  return { originals: originals.count, dupes: dupes.count };
}

const BRAND_DIRECTORY_BATCH = 1_000;
export const BRAND_LISTING_PAGE_SIZE = 24;

export async function readCatalogBrands(signal: AbortSignal) {
  const client = supabase;
  if (!client) throw new Error('The brand directory is unavailable.');

  return withRequestTimeout(async requestSignal => {
    const first = await client.from('dube_web_dupes').select('dupe_brand', { count: 'exact' })
      .order('listing_id').range(0, BRAND_DIRECTORY_BATCH - 1).abortSignal(requestSignal);
    if (first.error || first.count == null) throw new Error('The brand directory is unavailable.');
    const batchSize = first.data.length || BRAND_DIRECTORY_BATCH;
    const remaining = await Promise.all(Array.from(
      { length: Math.max(0, Math.ceil(first.count / batchSize) - 1) },
      (_, index) => client.from('dube_web_dupes').select('dupe_brand').order('listing_id')
        .range((index + 1) * batchSize, (index + 2) * batchSize - 1).abortSignal(requestSignal),
    ));
    const counts = new Map<string, number>();
    let listings = 0;
    for (const result of [first, ...remaining]) {
      if (result.error) throw new Error('The brand directory is unavailable.');
      for (const { dupe_brand } of result.data) {
        counts.set(dupe_brand, (counts.get(dupe_brand) ?? 0) + 1);
        listings += 1;
      }
    }
    if (listings !== first.count) throw new Error('The brand directory changed. Please retry.');
    return Array.from(counts, ([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  }, signal);
}

export async function readCatalogBrand(name: string, offset: number, signal: AbortSignal) {
  const client = supabase;
  if (!client) throw new Error('Brand listings are unavailable.');

  return withRequestTimeout(async requestSignal => {
    const { data: listings, error, count } = await client.from('dube_web_dupes').select(
      'listing_id, dupe_name, dupe_image_url, dupe_product_url, original_id, market_country',
      { count: 'exact' },
    ).eq('dupe_brand', name).order('dupe_name').order('listing_id')
      .range(offset, offset + BRAND_LISTING_PAGE_SIZE - 1).abortSignal(requestSignal);
    if (error || count == null) throw new Error('Brand listings are unavailable.');
    if (!listings.length) return { listings: [], count, originals: new Map<string, string>() };
    const ids = [...new Set(listings.map(listing => listing.original_id))];
    const { data: originals, error: originalsError } = await client.from('dube_web_originals')
      .select('id, house, name').in('id', ids).abortSignal(requestSignal);
    if (originalsError) throw new Error('Brand listings are unavailable.');
    return { listings, count, originals: new Map(originals.map(o => [o.id, `${o.house} ${o.name}`])) };
  }, signal);
}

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
  const notes = url.searchParams.getAll('note');
  const { data, error, status } = await withRequestTimeout(requestSignal => client.rpc('dube_read_catalog', {
    p_query: url.searchParams.get('q')?.trim() ?? '',
    p_offset: Number(offset),
    p_original_id: id,
    p_notes: notes,
  }).abortSignal(requestSignal), signal);
  if (error) return { path, status: status === 429 ? 'limited' : 'error' };
  if (data === null) return { path, status: 'missing' };
  if (!id && !notes.length && data.originals?.length) {
    const originals: CatalogOriginal[] = data.originals;
    const ids = originals.filter(item => item.image_url === undefined).map(item => item.id);
    if (ids.length) {
      try {
        const photos = await withRequestTimeout(requestSignal => client.from('dube_web_originals')
          .select('id, image_url').in('id', ids).abortSignal(requestSignal), signal, 2500);
        if (photos.data) {
          const images = new Map<string, string | null>(photos.data.map(photo => [photo.id, photo.image_url]));
          data.originals = originals.map(item => ({ ...item, image_url: item.image_url ?? images.get(item.id) }));
        }
      } catch {
        // The search results are still useful if the supplemental photo request fails.
      }
    }
  }
  return { path, status: 'ready', data };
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

import { useEffect, useState } from 'react';
import { supabase } from './auth';
import { productById } from './catalog';
import { withRequestTimeout } from './request-timeout';

export type PublishedListing = {
  listing_id: number; original_id: string; dupe_brand: string; dupe_name: string;
  dupe_product_url: string; dupe_image_url: string | null; format: 'spray' | 'oil' | 'multiple';
  vendor_rating: number | null; vendor_count: number | null;
  top_notes: string[]; heart_notes: string[]; base_notes: string[]; unranked_notes: string[];
};

const listingFields = 'listing_id,original_id,dupe_brand,dupe_name,dupe_product_url,dupe_image_url,format,vendor_rating,vendor_count,top_notes,heart_notes,base_notes,unranked_notes';

export function usePublishedListings(ids: string[], matchCurated = false) {
  const key = [...new Set(ids.filter(id => /^listing-[1-9]\d*$/.test(id) || (matchCurated && Object.hasOwn(productById, id))))].sort().join(',');
  const [result, setResult] = useState<{ key: string; rows: Record<string, PublishedListing>; error: boolean }>({ key: '', rows: {}, error: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!key) { setResult({ key, rows: {}, error: false }); return; }
    const controller = new AbortController();
    const selectedIds = key.split(',');
    const numericIds = selectedIds.filter(id => id.startsWith('listing-')).map(id => Number(id.slice(8))).filter(Number.isSafeInteger);
    const curated = selectedIds.filter(id => Object.hasOwn(productById, id)).map(id => productById[id]);
    async function load() {
      if (!supabase) throw new Error('Catalog unavailable');
      const rows: Record<string, PublishedListing> = {};
      for (let i = 0; i < numericIds.length; i += 100) {
        const response = await withRequestTimeout(signal => supabase!.from('dube_web_dupes')
          .select(listingFields)
          .in('listing_id', numericIds.slice(i, i + 100)).abortSignal(signal), controller.signal);
        if (response.error) throw response.error;
        for (const row of response.data ?? []) rows[`listing-${row.listing_id}`] = row as PublishedListing;
      }
      if (curated.length) {
        const originals = [...new Set(curated.map(product => product.originalId))];
        const urls = [...new Set(curated.map(product => product.sourceUrl))];
        const response = await withRequestTimeout(signal => supabase!.from('dube_web_dupes')
          .select(listingFields).in('original_id', originals).in('dupe_product_url', urls).abortSignal(signal), controller.signal);
        if (response.error) throw response.error;
        for (const product of curated) {
          const matches = ((response.data ?? []) as PublishedListing[]).filter(row =>
            row.original_id === product.originalId && row.dupe_product_url === product.sourceUrl && row.format === product.format);
          if (matches.length === 1) rows[product.id] = matches[0];
        }
      }
      if (!controller.signal.aborted) setResult({ key, rows, error: false });
    }
    load().catch(() => { if (!controller.signal.aborted) setResult({ key, rows: {}, error: true }); });
    return () => controller.abort();
  }, [key, attempt]);
  return { rows: result.key === key ? result.rows : {}, loading: Boolean(key) && result.key !== key,
    error: result.key === key && result.error, retry: () => { setResult({ key: '', rows: {}, error: false }); setAttempt(n => n + 1); } };
}

import { useEffect, useState } from 'react';
import { supabase } from './auth';
import { withRequestTimeout } from './request-timeout';

export type PublishedListing = {
  listing_id: number; original_id: string; dupe_brand: string; dupe_name: string;
  dupe_product_url: string; dupe_image_url: string | null; format: 'spray' | 'oil' | 'multiple';
  vendor_rating: number | null; vendor_count: number | null;
  top_notes: string[]; heart_notes: string[]; base_notes: string[]; unranked_notes: string[];
};

/** Load only the published rows needed by a personal shelf or comparison. */
export function usePublishedListings(ids: string[]) {
  const key = [...new Set(ids.filter(id => /^listing-[1-9]\d*$/.test(id)))].sort().join(',');
  const [result, setResult] = useState<{ key: string; rows: Record<string, PublishedListing>; error: boolean }>({ key: '', rows: {}, error: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!key) { setResult({ key, rows: {}, error: false }); return; }
    const controller = new AbortController();
    const numericIds = key.split(',').map(id => Number(id.slice(8))).filter(Number.isSafeInteger);
    async function load() {
      if (!supabase) throw new Error('Catalog unavailable');
      const rows: Record<string, PublishedListing> = {};
      for (let i = 0; i < numericIds.length; i += 100) {
        const response = await withRequestTimeout(signal => supabase!.from('dube_web_dupes')
          .select('listing_id,original_id,dupe_brand,dupe_name,dupe_product_url,dupe_image_url,format,vendor_rating,vendor_count,top_notes,heart_notes,base_notes,unranked_notes')
          .in('listing_id', numericIds.slice(i, i + 100)).abortSignal(signal), controller.signal);
        if (response.error) throw response.error;
        for (const row of response.data ?? []) rows[`listing-${row.listing_id}`] = row as PublishedListing;
      }
      if (!controller.signal.aborted) setResult({ key, rows, error: false });
    }
    load().catch(() => { if (!controller.signal.aborted) setResult({ key, rows: {}, error: true }); });
    return () => controller.abort();
  }, [key, attempt]);
  return { rows: result.key === key ? result.rows : {}, loading: Boolean(key) && result.key !== key,
    error: result.key === key && result.error, retry: () => { setResult({ key: '', rows: {}, error: false }); setAttempt(n => n + 1); } };
}

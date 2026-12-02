import { useEffect, useState } from 'react';
import { supabase } from './auth';
import { withRequestTimeout } from './request-timeout';

export type PublishedOffer = {
  offer_id: string;
  listing_id: number;
  offer_url: string;
  market_country: string;
  currency: string;
  format: 'spray' | 'oil';
  size_ml: number;
  price: number;
  checked_at: string;
};

const NO_OFFERS: Record<number, PublishedOffer[]> = {};

export function offerPrice(price: number, currency: string, unitPrice = false) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency, currencyDisplay: 'code',
    ...(unitPrice ? { minimumFractionDigits: 2, maximumFractionDigits: 4 } : {}),
  }).format(price);
}

export function comparisonBottleKey(offer: PublishedOffer) {
  return JSON.stringify([offer.offer_url, offer.format, offer.size_ml, offer.currency]);
}

export function preferredOffers(offers: PublishedOffer[], format: 'spray' | 'oil' | 'multiple') {
  return offers.filter(offer => format === 'multiple' || offer.format === format).sort((a, b) => {
    if (a.format !== b.format) return a.format === 'spray' ? -1 : 1;
    const standardSize = a.format === 'spray' ? 50 : 10;
    return Math.abs(a.size_ml - standardSize) - Math.abs(b.size_ml - standardSize)
      || a.size_ml - b.size_ml || a.offer_id.localeCompare(b.offer_id);
  });
}

export function usePublishedOffers(ids: number[]) {
  const key = [...new Set(ids.filter(id => Number.isSafeInteger(id) && id > 0))].sort((a, b) => a - b).join(',');
  const [result, setResult] = useState<{ key: string; rows: Record<number, PublishedOffer[]>; error: boolean }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const client = supabase;
    if (!key || !client) return;
    const controller = new AbortController();
    withRequestTimeout(signal => client.from('dube_web_dupe_offers')
      .select('offer_id,listing_id,offer_url,market_country,currency,format,size_ml,price,checked_at')
      .in('listing_id', key.split(',').map(Number)).abortSignal(signal), controller.signal)
      .then(({ data, error }) => {
        if (error) throw error;
        const rows: Record<number, PublishedOffer[]> = {};
        for (const offer of (data ?? []) as PublishedOffer[]) {
          if (!Number.isFinite(offer.price) || !Number.isFinite(offer.size_ml)
            || offer.price <= 0 || offer.size_ml <= 0 || !/^[A-Z]{3}$/.test(offer.currency)) continue;
          (rows[offer.listing_id] ??= []).push(offer);
        }
        if (!controller.signal.aborted) setResult({ key, rows, error: false });
      }).catch(() => {
        if (!controller.signal.aborted) setResult({ key, rows: NO_OFFERS, error: true });
      });
    return () => controller.abort();
  }, [key, attempt]);

  return {
    rows: result?.key === key ? result.rows : NO_OFFERS,
    loading: Boolean(key) && result?.key !== key,
    error: result?.key === key && result.error,
    retry: () => { setResult(undefined); setAttempt(value => value + 1); },
  };
}

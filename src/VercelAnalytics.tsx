import { useEffect, useSyncExternalStore } from 'react';
import { inject, pageview } from '@vercel/analytics';
import type { BeforeSendEvent } from '@vercel/analytics';
import { analyticsOptedIn, subscribeAnalyticsPreference } from './analytics';

export const vercelAnalyticsEnabled = import.meta.env.VITE_VERCEL_ENV === 'production';

const pageSections = new Set([
  'fragrances', 'notes', 'layer-clones', 'profile', 'catalog', 'product',
  'compare', 'brands', 'brand', 'my-bench', 'benches', 'method', 'not-found',
]);

function pageSection(pathname: string) {
  if (pathname === '/') return '/';
  const section = pathname.split('/')[1];
  if (section === 'fragrance') return '/catalog';
  return pageSections.has(section) ? '/' + section : '/not-found';
}

function beforeSend(event: BeforeSendEvent): BeforeSendEvent | null {
  if (event.type !== 'pageview' || !analyticsOptedIn()) return null;
  const url = new URL(event.url, window.location.origin);
  return { type: 'pageview', url: new URL(pageSection(url.pathname), window.location.origin).href };
}

export default function VercelAnalytics({ pathname }: { pathname: string }) {
  const optedIn = useSyncExternalStore(subscribeAnalyticsPreference, analyticsOptedIn);

  useEffect(() => {
    if (!vercelAnalyticsEnabled || !optedIn) return;
    inject({ framework: 'react', mode: 'production', disableAutoTrack: true, beforeSend });
  }, [optedIn]);

  useEffect(() => {
    if (!vercelAnalyticsEnabled || !optedIn) return;
    // The browser pathname stays "/" during hash navigation. Report the app section explicitly.
    const section = pageSection(pathname);
    pageview({ route: section, path: section });
  }, [optedIn, pathname]);

  return null;
}

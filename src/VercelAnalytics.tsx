import { useEffect, useSyncExternalStore } from 'react';
import { inject, pageview } from '@vercel/analytics';
import type { BeforeSendEvent } from '@vercel/analytics';
import { subscribeAnalyticsPreference, webAnalyticsAllowed } from './analytics';

export const vercelAnalyticsEnabled = import.meta.env.VITE_VERCEL_ENV === 'production';

const pageSections = new Set([
  'fragrances', 'notes', 'layer-clones', 'profile', 'catalog', 'product',
  'compare', 'brands', 'brand', 'my-bench', 'benches', 'method', 'suggest-a-dupe', 'not-found',
]);

function pageSection(pathname: string) {
  if (pathname === '/') return '/';
  const section = pathname.split('/')[1];
  if (section === 'fragrance') return '/catalog';
  return pageSections.has(section) ? '/' + section : '/not-found';
}

function beforeSend(event: BeforeSendEvent): BeforeSendEvent | null {
  if (event.type !== 'pageview' || !webAnalyticsAllowed()) return null;
  const url = new URL(event.url, window.location.origin);
  return { type: 'pageview', url: new URL(pageSection(url.pathname), window.location.origin).href };
}

function subscribePath(change: () => void) {
  window.addEventListener('hashchange', change);
  return () => window.removeEventListener('hashchange', change);
}

function currentPathname() {
  const { hash, pathname } = window.location;
  return hash.startsWith('#/') ? hash.slice(1).split('?')[0] : pathname;
}

export default function VercelAnalytics() {
  const pathname = useSyncExternalStore(subscribePath, currentPathname);
  const allowed = useSyncExternalStore(subscribeAnalyticsPreference, webAnalyticsAllowed);

  useEffect(() => {
    if (!allowed) return;
    inject({ framework: 'react', mode: 'production', disableAutoTrack: true, beforeSend });
  }, [allowed]);

  useEffect(() => {
    if (!allowed) return;
    // Report the app section without the fragrance, brand, or search from the route.
    const section = pageSection(pathname);
    pageview({ route: section, path: section });
  }, [allowed, pathname]);

  return null;
}

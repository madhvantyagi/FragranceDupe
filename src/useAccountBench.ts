import { useEffect, useRef, useState } from 'react';
import { loadAccountBench, reviewEntry, writeAccountEntry } from './bench-storage';
import type { AccountEntry } from './bench-storage';
import { rememberSharedScore } from './benchmark';
import { products } from './catalog';
import { collectionKey } from './collection-storage';
import { accountStorageKey, EMPTY_BENCH, readBench, STORAGE_KEY, toggleCompare, updateStoredBench, writeBench } from './domain';
import type { BenchState, CollectionEntry, CollectionFragrance, CollectionShelf, Review } from './types';

const productIds = new Set(products.map(product => product.id));

function browserBench(userId: string) {
  try { return readBench(window.localStorage, products, userId); }
  catch { return { state: EMPTY_BENCH, error: true }; }
}

function clearImportedEntries(userId: string, imported: BenchState) {
  if (!imported.saved.length && !Object.keys(imported.reviews).length && !Object.keys(imported.bottleSizes ?? {}).length && !imported.collection?.length) return;
  const latest = browserBench(userId);
  const personalEntries = (state: BenchState) => JSON.stringify([state.reviews, state.saved, state.bottleSizes, state.collection]);
  if (latest.error || personalEntries(latest.state) !== personalEntries(imported)) return;
  for (const review of Object.values(imported.reviews)) {
    if (review.shared && !rememberSharedScore(userId, review.productId, true)) return;
  }
  try { writeBench(window.localStorage, { ...EMPTY_BENCH, ...comparisonOf(latest.state) }, userId); }
  catch { /* The next import can safely retry existing entries. */ }
}

function comparisonOf({ compare, comparisonBottles }: BenchState) {
  return { compare, comparisonBottles };
}

export function useAccountBench(userId: string, notify: (message: string) => void) {
  const [initial] = useState(() => browserBench(userId));
  const [account, setAccount] = useState({ reviews: EMPTY_BENCH.reviews, saved: EMPTY_BENCH.saved, bottleSizes: {}, collection: [] as CollectionEntry[] });
  const [comparison, setComparison] = useState(() => comparisonOf(initial.state));
  const [comparisonError, setComparisonError] = useState(initial.error);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const pendingEntries = useRef(new Set<string>());

  useEffect(() => {
    const controller = new AbortController();
    const legacy = browserBench(userId);
    loadAccountBench(userId, legacy.state, controller.signal).then(loaded => {
      if (controller.signal.aborted) return;
      setAccount({ ...loaded, saved: loaded.saved.filter(id => productIds.has(id) || /^listing-[1-9]\d*$/.test(id)) });
      setStatus('ready');
      if (!legacy.error) clearImportedEntries(userId, legacy.state);
    }).catch(() => { if (!controller.signal.aborted) setStatus('error'); });
    return () => controller.abort();
  }, [userId, attempt]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== accountStorageKey(STORAGE_KEY, userId) && event.key !== null) return;
      const loaded = browserBench(userId);
      if (!loaded.error) setComparison(comparisonOf(loaded.state));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [userId]);

  function updateComparison(update: (state: BenchState) => BenchState) {
    const fallback = { ...EMPTY_BENCH, ...comparison };
    try {
      const updated = updateStoredBench(window.localStorage, products, fallback, update, userId);
      setComparison(comparisonOf(updated.state));
      setComparisonError(!updated.persisted);
    } catch {
      setComparison(comparisonOf(update(fallback)));
      setComparisonError(true);
    }
  }

  function setComparisonBottle(id: string, bottle: string) {
    updateComparison(state => state.compare.includes(id)
      ? { ...state, comparisonBottles: { ...state.comparisonBottles, [id]: bottle } }
      : state);
  }

  function checkReady() {
    if (status === 'ready') return true;
    notify(status === 'loading' ? 'Your account data is loading. Try again in a moment.' : 'Reload your account data before making changes.');
    return false;
  }

  async function write(entry: AccountEntry, update: (current: typeof account) => typeof account) {
    const key = `${entry.kind}:${entry.productId}`;
    if (pendingEntries.current.has(key)) return false;
    pendingEntries.current.add(key);
    try {
      await writeAccountEntry(userId, entry);
      setAccount(update);
      return true;
    } finally { pendingEntries.current.delete(key); }
  }

  async function saved(id: string) {
    if (!checkReady()) return;
    const value = account.saved.includes(id) ? null : true;
    try {
      if (await write({ kind: 'saved', productId: id, value }, current => ({
        ...current, saved: value ? [...current.saved, id] : current.saved.filter(item => item !== id),
      }))) notify(value ? 'Dupe saved.' : 'Dupe removed from Saved.');
    } catch { notify('Could not update Saved. Try again.'); }
  }

  async function setBottleSize(id: string, sizeMl: number) {
    if (!checkReady()) return;
    try {
      await write({ kind: 'bottle_size', productId: id, value: sizeMl }, current => ({
        ...current, bottleSizes: { ...current.bottleSizes, [id]: sizeMl },
      }));
    } catch { notify('Could not save your bottle size. Try again.'); }
  }

  async function setCollection(fragrance: CollectionFragrance, shelf: CollectionShelf | null) {
    if (!checkReady()) return;
    const productId = collectionKey(fragrance);
    const value = shelf ? { ...fragrance, shelf } : null;
    try {
      if (await write({ kind: 'collection', productId, value }, current => {
        const remaining = current.collection.filter(entry => collectionKey(entry) !== productId);
        return { ...current, collection: value ? [value, ...remaining] : remaining };
      })) notify(shelf === 'wishlist' ? `${fragrance.name} added to your wishlist.`
        : shelf === 'owned' ? `${fragrance.name} marked as owned.` : `${fragrance.name} removed from your collection.`);
    } catch { notify('Could not update your collection. Try again.'); }
  }

  async function saveReview(review: Review) {
    const updated = await write(reviewEntry(review), current => ({
      ...current, reviews: { ...current.reviews, [review.productId]: review },
    }));
    if (!updated) throw new Error('Review update in progress.');
    notify('Review saved.');
  }

  async function deleteReview(id: string) {
    const updated = await write({ kind: 'review', productId: id, value: null }, current => {
      const reviews = { ...current.reviews };
      delete reviews[id];
      return { ...current, reviews };
    });
    if (!updated) throw new Error('Review update in progress.');
    notify('Your review was deleted.');
  }

  function compare(id: string) {
    let message: string | null = null;
    updateComparison(state => {
      const result = toggleCompare(state.compare, id, products);
      message = result.message;
      const comparisonBottles = { ...state.comparisonBottles };
      if (!result.ids.includes(id)) delete comparisonBottles[id];
      return { ...state, compare: result.ids, comparisonBottles };
    });
    if (message) notify(message);
  }

  const state: BenchState = { version: 1, ...account, ...comparison };
  return {
    state, saved, setBottleSize, setCollection, saveReview, deleteReview, compare, checkReady, status, comparisonError,
    setComparisonBottle,
    clearCompare: () => updateComparison(state => ({ ...state, compare: [], comparisonBottles: {} })),
    dismissComparisonError: () => setComparisonError(false),
    reload: () => { setStatus('loading'); setAttempt(value => value + 1); },
  };
}

import type { BenchState, Criterion, Product, Review, Scores, StoragePort } from './types';
import { readCollection } from './collection-storage';

export const CRITERIA: { key: Criterion; label: string; hint: string; icon: string }[] = [
  { key: 'quality', label: 'Scent quality', hint: 'How enjoyable and well blended does it smell?', icon: 'heart-linear' },
  { key: 'similarity', label: 'Similarity', hint: 'How closely does it resemble the original?', icon: 'scales-linear' },
  { key: 'longevity', label: 'Longevity', hint: 'How satisfied are you with how long it lasts?', icon: 'clock-circle-linear' },
  { key: 'projection', label: 'Projection', hint: 'How well does its scent carry for you?', icon: 'graph-up-linear' },
  { key: 'drydown', label: 'Dry-down', hint: 'How enjoyable is the scent as it settles?', icon: 'chart-2-linear' },
  { key: 'value', label: 'Value', hint: 'How good is the experience for the price?', icon: 'star-linear' },
];
export const EMPTY_SCORES: Scores = { quality: null, similarity: null, longevity: null, projection: null, drydown: null, value: null };
export const EMPTY_BENCH: BenchState = { version: 1, reviews: {}, saved: [], compare: [] };
export const STORAGE_KEY = 'dupebench:v1';
export function accountStorageKey(key: string, userId: string) {
  return `dupe-account:${encodeURIComponent(userId)}:${key}`;
}

export function averageScore(scores?: Scores): { score: number; count: number } | null {
  if (!scores) return null;
  const values = CRITERIA.map(c => scores[c.key]).filter((v): v is number => typeof v === 'number' && v >= 1 && v <= 5);
  return values.length ? { score: values.reduce((a, b) => a + b, 0) / values.length, count: values.length } : null;
}
export function pricePerMl(product: Product): number | null {
  return product.format === 'spray' && product.price != null && product.price > 0 && product.sizeMl != null && product.sizeMl > 0 ? product.price / product.sizeMl : null;
}
export function searchMatches(haystack: string, query: string): boolean {
  const clean = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return clean(query).trim().split(/\s+/).every(term => clean(haystack).includes(term));
}
export function validateReview(value: unknown): value is Review {
  if (!value || typeof value !== 'object') return false;
  const v = value as Review;
  return typeof v.productId === 'string' && typeof v.text === 'string' && v.text.length <= 2000 && typeof v.wornHours === 'string' && typeof v.updatedAt === 'string' && !Number.isNaN(Date.parse(v.updatedAt)) && !!v.scores && CRITERIA.every(c => {
    const score = v.scores[c.key];
    return (c.key === 'similarity' && score === null) || (typeof score === 'number' && Number.isInteger(score) && score >= 1 && score <= 5);
  });
}
export function readBench(storage: StoragePort, catalog: Pick<Product, 'id' | 'originalId'>[], userId?: string): { state: BenchState; error: boolean } {
  try {
    const raw = storage.getItem(userId ? accountStorageKey(STORAGE_KEY, userId) : STORAGE_KEY);
    if (!raw) return { state: { ...EMPTY_BENCH }, error: false };
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== 1) return { state: { ...EMPTY_BENCH }, error: true };
    const valid = new Set(catalog.map(p => p.id));
    const ids = (v: unknown) => Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && (valid.has(s) || /^listing-[1-9]\d*$/.test(s))))] : [];
    const reviews: Record<string, Review> = {};
    if (parsed.reviews && typeof parsed.reviews === 'object') for (const [id, review] of Object.entries(parsed.reviews)) {
      if (valid.has(id) && validateReview(review) && review.productId === id) reviews[id] = review;
    }
    const comparison = ids(parsed.compare);
    const compare = comparison.slice(0, 3);
    const comparisonBottles: Record<string, string> = {};
    if (parsed.comparisonBottles && typeof parsed.comparisonBottles === 'object') {
      for (const id of compare) {
        const bottle = parsed.comparisonBottles[id];
        if (typeof bottle === 'string' && bottle.length > 0 && bottle.length <= 2048) comparisonBottles[id] = bottle;
      }
    }
    const bottleSizes: Record<string, number> = {};
    if (parsed.bottleSizes && typeof parsed.bottleSizes === 'object')
      for (const [id, size] of Object.entries(parsed.bottleSizes))
        if (valid.has(id) && typeof size === 'number' && Number.isFinite(size) && size > 0) bottleSizes[id] = size;
    const collection = readCollection(parsed.collection);
    return { state: { version: 1, reviews, saved: ids(parsed.saved), compare, bottleSizes, ...(Object.keys(comparisonBottles).length ? { comparisonBottles } : {}), ...(collection.length ? { collection } : {}) }, error: false };
  } catch { return { state: { ...EMPTY_BENCH }, error: true }; }
}
export function writeBench(storage: StoragePort, state: BenchState, userId?: string): boolean {
  try { storage.setItem(userId ? accountStorageKey(STORAGE_KEY, userId) : STORAGE_KEY, JSON.stringify(state)); return true; } catch { return false; }
}
export function updateStoredBench(storage: StoragePort, catalog: Pick<Product, 'id' | 'originalId'>[], fallback: BenchState, change: (state: BenchState) => BenchState, userId?: string): { state: BenchState; persisted: boolean } {
  const loaded = readBench(storage, catalog, userId);
  const next = change(loaded.error ? fallback : loaded.state);
  return { state: next, persisted: writeBench(storage, next, userId) };
}
export function toggleCompare(current: string[], id: string, products: Product[]): { ids: string[]; message: string | null } {
  if (current.includes(id)) return { ids: current.filter(x => x !== id), message: null };
  const product = products.find(p => p.id === id);
  if (!product && !/^listing-[1-9]\d*$/.test(id)) return { ids: current, message: 'This fragrance is not in the catalog.' };
  if (current.length >= 3) return { ids: current, message: 'You can compare up to three dupes. Remove one to add another.' };
  return { ids: [...current, id], message: null };
}

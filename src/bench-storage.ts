import { supabase } from './auth';
import { collectionKey, readCollection } from './collection-storage';
import { validateReview } from './domain';
import { withRequestTimeout } from './request-timeout';
import type { BenchState, CollectionEntry, Review, Scores } from './types';

type ReviewValue = { scores: Scores; text: string; wornHours: string };
export type AccountEntry = { productId: string; updatedAt?: string } & (
  | { kind: 'review'; value: ReviewValue | null }
  | { kind: 'saved'; value: true | null }
  | { kind: 'bottle_size'; value: number }
  | { kind: 'collection'; value: CollectionEntry | null }
);
type AccountBench = Pick<BenchState, 'reviews' | 'saved'> & { bottleSizes: Record<string, number>; collection: CollectionEntry[] };

const tableName = 'dube_bench_entries';
const conflict = 'user_id,kind,product_id';
const pageSize = 200;

function table() {
  if (!supabase) throw new Error('Account storage is unavailable.');
  return supabase.from(tableName);
}

export function reviewEntry(review: Review): AccountEntry {
  const { productId, scores, text, wornHours, updatedAt } = review;
  return { kind: 'review', productId, updatedAt, value: { scores, text, wornHours } };
}

function row(userId: string, entry: AccountEntry) {
  return {
    user_id: userId, product_id: entry.productId, kind: entry.kind, value: entry.value,
    updated_at: entry.updatedAt ?? new Date().toISOString(),
  };
}

export async function writeAccountEntry(userId: string, entry: AccountEntry) {
  const { error } = await withRequestTimeout(signal =>
    table().upsert(row(userId, entry), { onConflict: conflict }).abortSignal(signal));
  if (error) throw new Error('Account change could not be confirmed.');
}

export function loadAccountBench(userId: string, legacy: BenchState, signal?: AbortSignal): Promise<AccountBench> {
  return withRequestTimeout(requestSignal => readAccountBench(userId, legacy, requestSignal), signal);
}

async function readAccountBench(userId: string, legacy: BenchState, requestSignal: AbortSignal): Promise<AccountBench> {
  const entries: AccountEntry[] = [
    ...Object.values(legacy.reviews).map(reviewEntry),
    ...legacy.saved.map((productId): AccountEntry => ({ kind: 'saved', productId, value: true })),
    ...Object.entries(legacy.bottleSizes ?? {}).map(([productId, value]): AccountEntry => ({ kind: 'bottle_size', productId, value })),
    ...(legacy.collection ?? []).map((value): AccountEntry => ({ kind: 'collection', productId: collectionKey(value), value })),
  ];
  for (let start = 0; start < entries.length; start += pageSize) {
    const batch = entries.slice(start, start + pageSize).map(entry => row(userId, entry));
    const { error } = await table().upsert(batch, { onConflict: conflict, ignoreDuplicates: true }).abortSignal(requestSignal);
    if (error) throw new Error('Browser data could not be imported.');
  }

  const reviews: Record<string, Review> = Object.create(null);
  const bottleSizes: Record<string, number> = Object.create(null);
  const favorites: { id: string; savedAt: string }[] = [];
  const collectionEntries: { entry: CollectionEntry; savedAt: string }[] = [];
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await table().select('product_id,kind,value,updated_at')
      .eq('user_id', userId).not('value', 'is', null).order('kind').order('product_id')
      .range(start, start + pageSize - 1).abortSignal(requestSignal);
    if (error) throw new Error('Account data could not be loaded.');
    for (const { kind, product_id: id, value, updated_at: updatedAt } of data) {
      if (value === null) continue;
      if (kind === 'review') {
        const review = { productId: id, ...value, updatedAt };
        if (validateReview(review)) reviews[id] = review;
      } else if (kind === 'saved' && value === true) {
        favorites.push({ id, savedAt: updatedAt });
      } else if (kind === 'bottle_size' && typeof value === 'number') {
        bottleSizes[id] = value;
      } else if (kind === 'collection') {
        const [entry] = readCollection([value]);
        if (entry && collectionKey(entry) === id) collectionEntries.push({ entry, savedAt: updatedAt });
      }
    }
    if (data.length < pageSize) break;
  }
  const saved = favorites.sort((a, b) => a.savedAt.localeCompare(b.savedAt)).map(item => item.id);
  const collection = collectionEntries.sort((a, b) => b.savedAt.localeCompare(a.savedAt)).map(item => item.entry);
  return { reviews, saved, bottleSizes, collection };
}

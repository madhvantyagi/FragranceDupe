import type { Scores } from './types';
import { accountStorageKey } from './domain';

const url = '/api/dupebench/scores';
export type BenchTotals = Record<string, { count: number; overall: number }>;

export function sharedOnThisBrowser(userId: string, productId: string) {
  try { return localStorage.getItem(accountStorageKey(`dupebench:shared:${productId}`, userId)) === '1'; }
  catch { return false; }
}

export function rememberSharedScore(userId: string, productId: string, shared: boolean) {
  const key = accountStorageKey(`dupebench:shared:${productId}`, userId);
  try {
    if (shared) localStorage.setItem(key, '1');
    else localStorage.removeItem(key);
    return true;
  } catch { return false; }
}

export async function getBenchTotals(signal: AbortSignal): Promise<BenchTotals> {
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw Error('DupeBench unavailable');
  const data = await response.json();
  if (!data.products || typeof data.products !== 'object') throw Error('DupeBench unavailable');
  return data.products;
}

export async function contributeScores(productId: string, scores: Scores | null, userId: string) {
  const key = accountStorageKey('dupefragnance:contributor', userId);
  let token = localStorage.getItem(key);
  if (!token) {
    if (!scores) throw Error('Original browser identity unavailable');
    token = crypto.randomUUID();
    localStorage.setItem(key, token);
  }
  const response = await fetch(`${url}/${encodeURIComponent(productId)}`, {
    method: scores ? 'PUT' : 'DELETE', signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: scores ? JSON.stringify(scores) : undefined,
  });
  if (!response.ok || (await response.json()).shared !== Boolean(scores)) throw Error('DupeBench unavailable');
  rememberSharedScore(userId, productId, Boolean(scores));
  window.dispatchEvent(new Event('dupebench-change'));
}

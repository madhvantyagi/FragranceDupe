import { createContext, useContext } from 'react';
import type { BenchState, CollectionFragrance, CollectionShelf, Product, Review } from './types';
export interface BenchContextValue {
  state: BenchState;
  status: 'loading' | 'ready' | 'error';
  setBottleSize: (id: string, sizeMl: number) => void;
  saved: (id: string) => void;
  setCollection: (fragrance: CollectionFragrance, shelf: CollectionShelf | null) => void;
  compare: (id: string) => void;
  setComparisonBottle: (id: string, bottle: string) => void;
  clearCompare: () => void;
  rate: (product: Product) => void;
  saveReview: (review: Review) => void | Promise<void>;
  deleteReview: (id: string) => void | Promise<void>;
  notify: (text: string) => void;
}
export const BenchContext = createContext<BenchContextValue | null>(null);
export function useBench() { return useContext(BenchContext)!; }

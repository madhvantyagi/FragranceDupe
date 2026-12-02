export type Gender = 'Men' | 'Women' | 'Unisex';
export interface Original {
  id: string; name: string; house: string; concentration: string; family: string;
  notes: string[]; gender: Gender; description: string; sourceUrl: string; image: string; accent: string;
}
export interface Brand {
  id: string; name: string; url: string; description: string; specialty: string;
  mappingPractice: string; accent: string;
}
export interface Product {
  id: string; name: string; brandId: string; originalId: string; image: string; sourceUrl: string;
  mappingType: 'brand' | 'reported'; mappingSourceUrl: string; targetVersion: string;
  concentration: string | null; format: 'spray' | 'oil'; family: string; notes: string[];
  offerCheckedAt?: string; sizeMl: number | null; price: number | null; priceNote: string | null; available: boolean | null;
  vendorRating: number | null; vendorReviewCount: number | null; checkedAt: string; description: string;
}
export type Criterion = 'quality' | 'similarity' | 'longevity' | 'projection' | 'drydown' | 'value';
export type Scores = Record<Criterion, number | null>;
export interface Review { productId: string; scores: Scores; text: string; wornHours: string; updatedAt: string; shared?: boolean }
export type CollectionShelf = 'wishlist' | 'owned';
export interface CollectionFragrance {
  kind: 'original' | 'dupe' | 'listing'; id: string; name: string; house: string;
  edition: string; image: string; sourceUrl?: string;
}
export type CollectionEntry = CollectionFragrance & { shelf: CollectionShelf };
export interface BenchState { version: 1; reviews: Record<string, Review>; saved: string[]; compare: string[]; comparisonBottles?: Record<string, string>; bottleSizes?: Record<string, number>; collection?: CollectionEntry[] }
export interface StoragePort { getItem(key: string): string | null; setItem(key: string, value: string): void }

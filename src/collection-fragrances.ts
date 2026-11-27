import { brandById, originalById } from './catalog';
import type { CatalogOriginal } from './catalog-api';
import type { CollectionFragrance, Original, Product } from './types';
import originalPhotos from './data/original-photos.json';

export function collectionOriginal(original: Original | CatalogOriginal): CollectionFragrance {
  const local = originalById[original.id];
  const photo = (originalPhotos as Record<string, { image: string }>)[original.id];
  return {
    kind: 'original', id: original.id, name: original.name, house: original.house,
    edition: original.concentration || '',
    image: 'image' in original ? original.image : photo?.image || original.image_url || local?.image || '',
  };
}

export function collectionDupe(product: Product): CollectionFragrance {
  return {
    kind: 'dupe', id: product.id, name: product.name, house: brandById[product.brandId].name,
    edition: product.concentration || (product.format === 'oil' ? 'Perfume oil' : ''), image: product.image,
  };
}

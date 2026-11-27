import type { CollectionEntry, CollectionFragrance } from './types';

export const collectionKey = ({ kind, id }: CollectionFragrance) => `${kind}:${id}`;

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch {
    return false;
  }
}

export function readCollection(value: unknown): CollectionEntry[] {
  if (!Array.isArray(value)) return [];
  const entries = new Map<string, CollectionEntry>();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { kind, id, shelf, name, house, edition, image, sourceUrl } = item;
    if ((kind !== 'original' && kind !== 'dupe' && kind !== 'listing')
      || typeof id !== 'string' || !/^[\w-]+$/.test(id)
      || (shelf !== 'wishlist' && shelf !== 'owned')
      || typeof name !== 'string' || !name.trim()
      || typeof house !== 'string' || !house.trim()) continue;
    const entry: CollectionEntry = {
      kind, id, shelf, name, house, edition: typeof edition === 'string' ? edition : '',
      image: isHttpUrl(image) || (typeof image === 'string' && /^\/images\/[\w./-]+$/.test(image)) ? image : '',
      sourceUrl: kind === 'listing' && isHttpUrl(sourceUrl) ? sourceUrl : undefined,
    };
    entries.set(collectionKey(entry), entry);
  }
  return [...entries.values()];
}

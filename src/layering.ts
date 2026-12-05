import manifest from './data/note-search.json';

export const phases = [
  ['top_notes', 'Opening'], ['heart_notes', 'Heart'],
  ['base_notes', 'Dry-down'], ['unranked_notes', 'Stage unspecified'],
] as const;
type Phase = typeof phases[number][0];

export type LayerClone = Record<Phase, string[]> & {
  listing_id: number; dupe_name: string; dupe_brand: string; dupe_image_url: string | null;
  dupe_product_url: string; original_house?: string | null; original_name?: string | null;
};
const notes = new Map(Object.entries(manifest.notes));
const aliases = new Map(Object.entries(manifest.aliases));

export function resolveNote(raw: string) {
  const name = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  const key = aliases.get(name) ?? name;
  const entry = notes.get(key);
  return { key, label: entry?.label ?? raw.trim(), image: entry?.image ?? null };
}

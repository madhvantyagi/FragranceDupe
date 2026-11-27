import manifest from './data/note-search.json';

export const phases = [
  ['top_notes', 'Opening'], ['heart_notes', 'Heart'],
  ['base_notes', 'Dry-down'], ['unranked_notes', 'Stage unspecified'],
] as const;
type Phase = typeof phases[number][0];

export type LayerClone = Record<Phase, string[]> & {
  listing_id: number; dupe_name: string; dupe_brand: string; dupe_image_url: string | null;
  dupe_product_url: string;
};
const notes = new Map(Object.entries(manifest.notes));
const aliases = new Map(Object.entries(manifest.aliases));

export function resolveNote(raw: string) {
  const name = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  const key = aliases.get(name) ?? name;
  const entry = notes.get(key);
  return { key, label: entry?.label ?? raw.trim(), image: entry?.image ?? null };
}

// Each bottle gets one vote per canonical note in each published phase.
export function blendProfile(slots: (LayerClone | null)[]) {
  return phases.map(([phase, title]) => {
    const rows = new Map<string, ReturnType<typeof resolveNote> & { slots: number[] }>();
    slots.forEach((clone, slot) => {
      for (const raw of clone?.[phase] ?? []) {
        const note = resolveNote(raw);
        if (!note.key) continue;
        let row = rows.get(note.key);
        if (!row) {
          row = { ...note, slots: [] };
          rows.set(note.key, row);
        }
        if (!row.slots.includes(slot)) row.slots.push(slot);
      }
    });
    return { phase, title, rows: [...rows.values()].sort((a, b) =>
      b.slots.length - a.slots.length || a.label.localeCompare(b.label)) };
  });
}

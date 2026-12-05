import { phases, resolveNote } from './layering';
import type { LayerClone } from './layering';
import { noteFamily } from './scentFamilies';

export const stages = [
  { title: 'Opening', hint: 'First 30 min', about: 'What you smell right after spraying.' },
  { title: 'Heart', hint: '1–3 hours', about: 'The main character once the opening fades.' },
  { title: 'Dry-down', hint: '3+ hours', about: 'What stays on your skin for the rest of the day.' },
] as const;

// The scent families in a fixed order, from the most volatile to what lasts; "Other" last.
export const groups = [
  { key: 'Citrus', name: 'Citrus', phrase: 'citrusy', noun: 'citrus' },
  { key: 'Green & fresh', name: 'Green & fresh', phrase: 'green and fresh', noun: 'greenery' },
  { key: 'Fruity', name: 'Fruity', phrase: 'fruity', noun: 'fruit' },
  { key: 'Floral', name: 'Floral', phrase: 'floral', noun: 'florals' },
  { key: 'Spicy', name: 'Spicy', phrase: 'spicy', noun: 'spice' },
  { key: 'Sweet', name: 'Sweet', phrase: 'sweet', noun: 'sweetness' },
  { key: 'Amber & resin', name: 'Amber & resin', phrase: 'ambery', noun: 'amber' },
  { key: 'Woody', name: 'Woody', phrase: 'woody', noun: 'woods' },
  { key: 'Musk & leather', name: 'Musk & leather', phrase: 'musky', noun: 'musk' },
  { key: 'Other', name: 'Other notes', phrase: 'hard to place', noun: 'other notes' },
] as const;
export type Group = typeof groups[number];
const groupOf = (family: string) => Math.max(0, groups.findIndex(group => group.key === family));

// Notes a brand lists without a stage are placed where that family usually sits on skin.
const usualStage: Record<string, number> = {
  Citrus: 0, 'Green & fresh': 0, Fruity: 0,
  Floral: 1, Spicy: 1, Other: 1,
  Woody: 2, 'Amber & resin': 2, 'Musk & leather': 2, Sweet: 2,
};

export type BlendNote = ReturnType<typeof resolveNote> & { family: string; group: number; stage: number; slots: number[] };

// Catalog labels are sometimes lower case ("honeysuckle"); show them like the rest.
export const noteName = (label: string) => label === label.toLowerCase() ? label.replace(/\b\p{L}/gu, letter => letter.toUpperCase()) : label;

const byPresence = (a: BlendNote, b: BlendNote) => b.slots.length - a.slots.length || a.label.localeCompare(b.label);

export function blendJourney(slots: (LayerClone | null)[]) {
  const staged = stages.map(() => new Map<string, BlendNote>());
  const overall = new Map<string, BlendNote>();
  slots.forEach((clone, slot) => {
    if (!clone) return;
    phases.forEach(([phase], index) => {
      for (const raw of clone[phase] ?? []) {
        const note = resolveNote(raw);
        if (!note.key) continue;
        const family = noteFamily(note.key).name;
        const stage = index < 3 ? index : usualStage[family] ?? 1;
        for (const map of [staged[stage], overall]) {
          let entry = map.get(note.key);
          if (!entry) map.set(note.key, entry = { ...note, label: noteName(note.label), family, group: groupOf(family), stage, slots: [] });
          entry.stage = Math.min(entry.stage, stage);
          if (!entry.slots.includes(slot)) entry.slots.push(slot);
        }
      }
    });
  });

  const journey = staged.map((map, index) => {
    const notes = [...map.values()].sort((a, b) => a.group - b.group || byPresence(a, b));
    // Each bottle that lists a note counts once, so a note two bottles share weighs double.
    const weights = groups.map((_, group) => notes.filter(note => note.group === group)
      .reduce((sum, note) => sum + note.slots.length, 0));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const bySlot = slots.map((_, slot) => notes.filter(note => note.slots.includes(slot)).length);
    return { ...stages[index], notes, total, shares: weights.map(weight => total ? weight / total : 0), bySlot };
  });

  const all = [...overall.values()].sort((a, b) => a.stage - b.stage || byPresence(a, b));
  return {
    journey,
    shared: all.filter(note => note.slots.length > 1),
    adds: slots.map((_, slot) => all.filter(note => note.slots.length === 1 && note.slots[0] === slot)),
    families: new Set(all.map(note => note.family)),
  };
}

type Stage = ReturnType<typeof blendJourney>['journey'][number];

// The groups that carry a stage: the largest, plus the runner-up when it is close.
export function leadingGroups(stage: Stage) {
  const ranked = stage.shares.map((share, index) => ({ share, index }))
    .filter(entry => entry.share > 0 && groups[entry.index].key !== 'Other')
    .sort((a, b) => b.share - a.share || a.index - b.index);
  return ranked.filter((entry, rank) => rank === 0 || (rank === 1 && entry.share >= ranked[0].share * 0.6)).map(entry => groups[entry.index]);
}

const phrase = ([lead, second]: Group[]) => lead.phrase + (second ? ' with a touch of ' + second.noun : '');

export function blendSummary(journey: Stage[]) {
  const listed = journey.filter(stage => stage.total);
  if (!listed.length) return null;
  const first = leadingGroups(listed[0]);
  const last = leadingGroups(listed[listed.length - 1]);
  if (!first.length || !last.length) return null;
  if (listed.length === 1 || first.map(group => group.key).join() === last.map(group => group.key).join()) {
    return `Stays ${phrase(first)} from the first spray to the dry-down.`;
  }
  return `Opens ${phrase(first)}, then dries down ${phrase(last)}.`;
}

// Which bottle lists the most notes in a stage, when one clearly does.
export function stageLead(stage: Stage) {
  const filled = stage.bySlot.filter(count => count > 0).length;
  if (filled < 2) return null;
  const most = Math.max(...stage.bySlot);
  const leaders = stage.bySlot.flatMap((count, slot) => count === most ? [slot] : []);
  return leaders.length === 1 ? leaders[0] : 'even';
}

const gaps = [
  { families: ['Citrus', 'Green & fresh'], title: 'Nothing fresh yet', line: 'A bergamot clone brightens the opening.', note: 'bergamot' },
  { families: ['Sweet', 'Amber & resin'], title: 'Nothing warm yet', line: 'A vanilla clone softens the dry-down.', note: 'vanilla' },
  { families: ['Woody', 'Musk & leather'], title: 'Nothing to anchor it', line: 'A sandalwood clone helps the blend last.', note: 'sandalwood' },
  { families: ['Floral'], title: 'No florals yet', line: 'A rose clone rounds out the heart.', note: 'rose' },
];

export function blendGap(present: Set<string>) {
  if (!present.size) return null;
  return gaps.find(gap => !gap.families.some(family => present.has(family))) ?? null;
}

// Among clones carrying the missing note, prefer one that shares notes with the blend so it reads as one scent.
export function pickSuggestion(candidates: LayerClone[], slots: (LayerClone | null)[], blendNotes: Set<string>) {
  const taken = new Set(slots.flatMap(slot => slot ? [slot.listing_id] : []));
  let best: LayerClone | null = null;
  let bestOverlap = -1;
  for (const clone of candidates) {
    if (taken.has(clone.listing_id)) continue;
    const keys = new Set(phases.flatMap(([phase]) => (clone[phase] ?? []).map(raw => resolveNote(raw).key)));
    const overlap = [...keys].filter(key => blendNotes.has(key)).length;
    if (overlap > bestOverlap) { best = clone; bestOverlap = overlap; }
  }
  return best;
}

import { expect, it } from 'vitest';
import { blendGap, blendJourney, blendSummary, groups, leadingGroups, noteName, pickSuggestion, stageLead, stages } from '../src/blend';
import { noteFamily } from '../src/scentFamilies';
import type { LayerClone } from '../src/layering';

const clone = (listing_id: number, notes: Partial<LayerClone>): LayerClone => ({
  listing_id, dupe_brand: 'House', dupe_name: 'Clone ' + listing_id, dupe_image_url: null, dupe_product_url: '',
  top_notes: [], heart_notes: [], base_notes: [], unranked_notes: [], ...notes,
});
const share = (stage: ReturnType<typeof blendJourney>['journey'][number], key: string) =>
  stage.shares[groups.findIndex(group => group.key === key)];

const verse = clone(1, { top_notes: ['Bergamot', 'Sichuan pepper'], heart_notes: ['Lavender'], base_notes: ['Vanilla', 'Ambroxan'] });
const sweven = clone(2, { top_notes: ['Saffron', 'Orange', 'bergamot'], base_notes: ['Ambroxan', 'Cedarwood', 'Cedar'] });

it('weighs each stage by group, counting every bottle once per note and keeping published stages', () => {
  const { journey, shared, adds } = blendJourney([verse, null, sweven]);
  const [opening, heart, drydown] = journey;
  // Bergamot (both bottles) + orange = 3 citrus mentions; Sichuan pepper + saffron = 2 spicy.
  expect([share(opening, 'Citrus'), share(opening, 'Spicy')]).toEqual([3 / 5, 2 / 5]);
  expect(opening.notes.map(note => note.label)).toEqual(['Bergamot', 'Orange', 'Saffron', 'Sichuan Pepper']);
  expect(share(heart, 'Green & fresh')).toBe(1);
  expect(drydown.total).toBe(4);
  expect(drydown.shares.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1);
  expect(opening.bySlot).toEqual([2, 0, 3]);
  expect(shared.map(note => note.label).sort()).toEqual(['Ambroxan', 'Bergamot']);
  expect(adds[0].map(note => note.label)).toEqual(['Sichuan Pepper', 'Lavender', 'Vanilla']);
  expect(adds[1]).toHaveLength(0);
});

it('places unstaged notes where their family usually sits', () => {
  const bottle = clone(1, { unranked_notes: ['Lemon', 'Rose', 'Uncatalogued accord', 'Amber', 'Jasmine'] });
  const [opening, heart, drydown] = blendJourney([bottle, null, null]).journey;
  expect(opening.notes.map(note => note.label)).toEqual(['Lemon']);
  expect(share(heart, 'Floral')).toBeCloseTo(2 / 3);
  expect(share(heart, 'Other')).toBeCloseTo(1 / 3);
  expect(share(drydown, 'Amber & resin')).toBe(1);
  expect(blendJourney([null, null, null]).journey.every(stage => !stage.total)).toBe(true);
});

it('summarises the blend in plain words from the groups that lead each end', () => {
  const { journey } = blendJourney([verse, null, sweven]);
  expect(leadingGroups(journey[0]).map(group => group.key)).toEqual(['Citrus', 'Spicy']);
  expect(blendSummary(journey)).toBe('Opens citrusy with a touch of spice, then dries down musky.');
  const flat = blendJourney([clone(3, { top_notes: ['Cedar'], base_notes: ['Vetiver'] }), null, null]).journey;
  expect(blendSummary(flat)).toBe('Stays woody from the first spray to the dry-down.');
  expect(blendSummary(blendJourney([null, null, null]).journey)).toBeNull();
});

it('names the bottle that lists the most notes in a stage', () => {
  const [opening, heart] = blendJourney([verse, null, sweven]).journey;
  expect(stageLead(opening)).toBe(2);
  expect(stageLead(heart)).toBeNull();
  const even = blendJourney([clone(1, { top_notes: ['Lemon'] }), clone(2, { top_notes: ['Lime'] }), null]).journey[0];
  expect(stageLead(even)).toBe('even');
});

it('explains every stage in plain words', () => {
  expect(stages.map(stage => [stage.title, stage.hint])).toEqual([['Opening', 'First 30 min'], ['Heart', '1–3 hours'], ['Dry-down', '3+ hours']]);
  expect(stages.every(stage => stage.about.endsWith('.'))).toBe(true);
});

it('files common catalog notes into a family and tidies lower-case labels', () => {
  for (const [note, family] of [['cloves', 'Spicy'], ['ambrozan', 'Musk & leather'], ['marigold', 'Floral'], ['evernyl', 'Woody'],
    ['fir balsam', 'Woody'], ['tobacco', 'Woody'], ['pineapple', 'Fruity'], ['orange blossom', 'Floral']]) {
    expect(noteFamily(note).name, note).toBe(family);
  }
  expect(noteName('honeysuckle')).toBe('Honeysuckle');
  expect(noteName('pink pepper')).toBe('Pink Pepper');
  expect(noteName('Iso E Super')).toBe('Iso E Super');
});

it('names the first missing family and prefers a suggestion that bridges the blend', () => {
  const { families } = blendJourney([clone(1, { top_notes: ['Saffron'], base_notes: ['Ambroxan', 'Cedarwood'] }), null, null]);
  expect(blendGap(families)?.note).toBe('bergamot');
  expect(blendGap(new Set(['Citrus', 'Sweet', 'Woody', 'Floral']))).toBeNull();
  expect(blendGap(new Set())).toBeNull();

  const taken = clone(5, { top_notes: ['Bergamot'], base_notes: ['Ambroxan'] });
  const plain = clone(6, { top_notes: ['Bergamot'] });
  const bridge = clone(7, { top_notes: ['Bergamot'], base_notes: ['Cedar', 'Ambroxan'] });
  const blendNotes = new Set(['saffron', 'ambroxan', 'cedar']);
  expect(pickSuggestion([taken, plain, bridge], [taken, null, null], blendNotes)?.listing_id).toBe(7);
  expect(pickSuggestion([taken], [taken, null, null], blendNotes)).toBeNull();
});

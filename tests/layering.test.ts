import { expect, it } from 'vitest';
import { scentMap } from '../src/scentFamilies';import { blendProfile } from '../src/layering';
import type { LayerClone } from '../src/layering';

it('counts each bottle once per canonical note and preserves its published stage', () => {
  const first: LayerClone = {
    listing_id: 1, dupe_brand: 'First house', dupe_name: 'A', dupe_image_url: null, dupe_product_url: '',
    top_notes: ['Rose', 'Cedarwood', 'cedar'], heart_notes: [], base_notes: [], unranked_notes: ['Incense'],
  };
  const third = { ...first, listing_id: 2, top_notes: ['Cedar'], base_notes: ['Rose'], unranked_notes: [] };
  const [opening, heart, base, unstaged] = blendProfile([first, null, third]);
  expect(opening.rows.map(row => [row.label, row.slots])).toEqual([['Cedar', [0, 2]], ['Rose', [0]]]);
  expect(heart.rows).toEqual([]);
  expect(base.rows[0].slots).toEqual([2]);
  expect(unstaged.rows[0].label).toBe('Incense');
  expect(blendProfile([null, null, null]).every(stage => !stage.rows.length)).toBe(true);
});

it('compares families across stages and bottles without counting repeated notes twice in the totals', () => {
  const bottle: LayerClone = {
    listing_id: 1, dupe_brand: 'First house', dupe_name: 'A', dupe_image_url: null, dupe_product_url: '',
    top_notes: ['Blood orange', 'Orange blossom', 'Cardamom'], heart_notes: [], base_notes: ['Vanilla'],
    unranked_notes: ['Vanilla bean', 'Uncatalogued accord'],
  };
  const second = { ...bottle, listing_id: 2, top_notes: ['Vanilla bean'], base_notes: [], unranked_notes: [] };
  const map = scentMap(blendProfile([bottle, null, second]));
  expect([map.unique, map.shared]).toEqual([5, 1]);
  expect(map.groups.map(group => group.name)).toEqual(expect.arrayContaining(['Citrus', 'Floral', 'Spicy', 'Other']));
  const sweet = map.groups[0];
  expect([sweet.name, sweet.mentions]).toEqual(['Sweet', 2]);
  expect(sweet.cells.map(cell => cell.length)).toEqual([1, 0, 1, 1]);
  expect(sweet.bottles.map(cell => cell.length)).toEqual([1, 0, 1]);
});

import { describe, expect, it } from 'vitest';
import { averageScore, pricePerMl, readBench, writeBench, updateStoredBench, toggleCompare, searchMatches, validateReview, EMPTY_BENCH } from '../src/domain';
import type { Product, Review, StoragePort } from '../src/types';

const product = (id: string, originalId = 'aventus'): Product => ({ id, originalId, name: 'Musky Oakmoss', brandId: 'dossier', image: '', sourceUrl: 'https://dossier.co/', mappingType: 'brand', mappingSourceUrl: 'https://dossier.co/', targetVersion: 'Unspecified', concentration: 'Eau de Parfum', format: 'spray', family: 'Fresh', notes: [], sizeMl: 50, price: 49, priceNote: null, available: true, vendorRating: 4.4, vendorReviewCount: 2040, checkedAt: '2026-11-17', description: '' });
const review: Review = { productId: 'a', scores: { quality: 4, similarity: null, longevity: 3, projection: 5, drydown: 4, value: 5 }, text: 'An honest impression', wornHours: '6', updatedAt: '2026-11-17T00:00:00.000Z' };

describe('honest scores and price comparisons', () => {
  it('averages only genuinely rated criteria and reports coverage', () => {
    expect(averageScore(review.scores)).toEqual({ score: 4.2, count: 5 });
    expect(averageScore({ ...review.scores, similarity: 3 })?.score).toBe(4);
    expect(averageScore(undefined)).toBeNull();
  });
  it('does not turn missing prices or size into zero, or rank oils with sprays', () => {
    expect(pricePerMl(product('a'))).toBe(0.98);
    expect(pricePerMl({ ...product('a'), price: null })).toBeNull();
    expect(pricePerMl({ ...product('a'), sizeMl: 0 })).toBeNull();
    expect(pricePerMl({ ...product('a'), format: 'oil' })).toBeNull();
  });
  it('requires the five experience criteria, with similarity optional', () => {
    expect(validateReview(review)).toBe(true);
    expect(validateReview({ ...review, scores: { ...review.scores, quality: null } })).toBe(false);
    expect(validateReview({ ...review, scores: { ...review.scores, similarity: 8 } })).toBe(false);
  });
  it('normalizes accents for fragrance searching', () => {
    expect(searchMatches('Baccarat Rouge 540, Maison Francis Kurkdjian', 'rouge 540')).toBe(true);
    expect(searchMatches('Déjà Vu', 'deja')).toBe(true);
  });
});

describe('a usable personal bench', () => {
  it('compares up to three products across originals and published listings', () => {
    const products = [product('a'), product('b'), product('c'), product('d'), product('e', 'santal-33')];
    expect(toggleCompare(['a', 'b', 'c'], 'd', products).ids).toEqual(['a', 'b', 'c']);
    expect(toggleCompare(['a', 'b', 'c'], 'd', products).message).toContain('three');
    expect(toggleCompare(['a', 'b'], 'a', products).ids).toEqual(['b']);
    expect(toggleCompare(['a', 'b'], 'e', products).ids).toEqual(['a', 'b', 'e']);
    expect(toggleCompare(['a'], 'listing-42', products).ids).toEqual(['a', 'listing-42']);
  });
  it('round-trips real saved reviews, without duplicates or unknown products', () => {
    let raw: string | null = null;
    const storage: StoragePort = { getItem: () => raw, setItem: (_key, v) => { raw = v; } };
    const state = { ...EMPTY_BENCH, reviews: { a: review }, saved: ['a', 'a', 'unknown'] };
    expect(writeBench(storage, state)).toBe(true);
    const loaded = readBench(storage, [product('a'), product('b')]);
    expect(loaded.state.saved).toEqual(['a']);
    expect(loaded.state.reviews.a).toEqual(review);
    expect(loaded.error).toBe(false);
  });
  it('recovers safely from corrupt and unavailable storage', () => {
    expect(readBench({ getItem: () => '{invalid', setItem() {} }, []).error).toBe(true);
    const unavailable = { getItem() { throw Error('blocked'); }, setItem() { throw Error('quota'); } };
    expect(readBench(unavailable, []).state).toEqual(EMPTY_BENCH);
    expect(writeBench(unavailable, EMPTY_BENCH)).toBe(false);
  });
  it('rejects malformed stored ratings instead of rendering false scores', () => {
    const malformed = { ...EMPTY_BENCH, reviews: { a: { ...review, scores: { ...review.scores, value: -2 } } } };
    const storage = { getItem: () => JSON.stringify(malformed), setItem() {} };
    expect(readBench(storage, [product('a')]).state.reviews).toEqual({});
  });
  it('preserves reviews from another tab when applying a later change', () => {
    let raw: string | null = null;
    const storage: StoragePort = { getItem: () => raw, setItem: (_key, v) => { raw = v; } };
    const catalog = [product('a'), product('b')];
    updateStoredBench(storage, catalog, EMPTY_BENCH, latest => ({ ...latest, reviews: { ...latest.reviews, a: review } }));
    const reviewB = { ...review, productId: 'b' };
    updateStoredBench(storage, catalog, EMPTY_BENCH, latest => ({ ...latest, reviews: { ...latest.reviews, b: reviewB } }));
    expect(Object.keys(readBench(storage, catalog).state.reviews)).toEqual(['a', 'b']);
  });
  it('restores comparisons across originals and published listings and retains deletion intent', () => {
    const catalog = [product('a'), product('b', 'santal-33'), product('c')];
    let raw = JSON.stringify({ ...EMPTY_BENCH, reviews: { a: review }, compare: ['a', 'b', 'listing-42'] });
    const storage: StoragePort = { getItem: () => raw, setItem: (_key, v) => { raw = v; } };
    expect(readBench(storage, catalog).state.compare).toEqual(['a', 'b', 'listing-42']);
    updateStoredBench(storage, catalog, EMPTY_BENCH, latest => ({ ...latest, reviews: {} }));
    expect(readBench(storage, catalog).state.reviews).toEqual({});
  });
});

it('uses the selected size’s listed price, source and unit cost after reloading the shelf', async () => {
  const { productById, selectedBottle } = await import('../src/catalog');
  const product = productById['scentra-no-5-inspired-by-creed-aventus'];
  let raw = '';
  const storage = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; } };
  writeBench(storage, { ...EMPTY_BENCH, bottleSizes: { [product.id]: 100 } });
  const { state } = readBench(storage, [product]);
  const chosen = selectedBottle(product, state.bottleSizes);
  expect(chosen.price).toBe(59.99);
  expect(pricePerMl(chosen)).toBeCloseTo(0.5999);
  expect(chosen.sourceUrl).not.toBe(product.sourceUrl);
  expect(selectedBottle(product, { [product.id]: 999 })).toBe(product);
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { BenchContext } from '../src/context';
import { EMPTY_BENCH } from '../src/domain';
import { ComparisonStudioPage } from '../src/Workbench';
import { MyBenchPage } from '../src/pages';
import { comparisonBottleKey } from '../src/published-offers';
import type { PublishedOffer } from '../src/published-offers';

const { prices } = vi.hoisted(() => ({ prices: { rows: {} as Record<number, PublishedOffer[]> } }));
vi.mock('../src/published-offers', async importOriginal => ({
  ...await importOriginal<typeof import('../src/published-offers')>(),
  usePublishedOffers: () => prices,
}));

vi.mock('../src/published-listings', () => ({ usePublishedListings: () => ({ rows: { 'listing-42': {
  listing_id: 42, original_id: 'aventus', dupe_brand: 'Example', dupe_name: 'New Scent',
  dupe_product_url: 'https://seller.example/scent', dupe_image_url: null, format: 'spray',
  vendor_rating: null, vendor_count: null, top_notes: ['Bergamot'], heart_notes: [], base_notes: [], unranked_notes: [],
} }, loading: false, error: false, retry: vi.fn() }) }));
afterEach(() => { cleanup(); prices.rows = {}; });
function provider(child: React.ReactNode) {
  const compare = vi.fn(); const saved = vi.fn();
  function TestBench() {
    const [comparisonBottles, setBottles] = useState<Record<string, string>>({});
    return <BenchContext.Provider value={{ state: { ...EMPTY_BENCH, saved: ['listing-42'], compare: ['listing-42', 'oakcha-ineffable'], comparisonBottles },
      status: 'ready', saved, compare, setBottleSize: vi.fn(),
      setComparisonBottle: (id, key) => setBottles(current => ({ ...current, [id]: key })),
      setCollection: vi.fn(), clearCompare: vi.fn(), rate: vi.fn(), saveReview: vi.fn(), deleteReview: vi.fn(), notify: vi.fn() }}>{child}</BenchContext.Provider>;
  }
  render(<TestBench />);
  return { compare, saved };
}
it('compares a database listing with a curated dupe and keeps unknown prices unverified', () => {
  const { compare } = provider(<ComparisonStudioPage />);
  const table = screen.getByRole('table');
  expect(within(table).getByRole('link', { name: 'New Scent' })).toBeTruthy();
  expect(within(table).getByText('Ineffable')).toBeTruthy();
  expect(within(table).getByText('Bergamot')).toBeTruthy();
  expect(within(table).getByText('Check price')).toBeTruthy();
  fireEvent.click(within(table).getByRole('button', { name: 'Remove New Scent' }));
  expect(compare).toHaveBeenCalledWith('listing-42');
});
it('shows a saved database listing on the saved page', () => {
  const { saved, compare } = provider(<MyBenchPage />);
  expect(screen.getByRole('link', { name: 'New Scent' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Remove from saved fragrances' }));
  expect(saved).toHaveBeenCalledWith('listing-42');
  fireEvent.click(screen.getByRole('button', { name: /Added to compare/ }));
  expect(compare).toHaveBeenCalledWith('listing-42');
});

it('shows native currency and updates the cost per mL when the bottle changes', () => {
  const offer = {
    listing_id: 42, currency: 'GBP', market_country: 'GB', format: 'spray' as const,
    checked_at: '2026-12-02T18:00:00Z',
  };
  prices.rows[42] = [
    { ...offer, offer_id: 'one', offer_url: 'https://seller.example/scent?variant=1', price: 26, size_ml: 50 },
    { ...offer, offer_id: 'two', offer_url: 'https://seller.example/scent?variant=2', price: 41, size_ml: 100 },
  ];
  provider(<ComparisonStudioPage />);
  const table = within(screen.getByRole('table'));
  expect(table.getByRole('link', { name: /GBP\s+26.00/ }).getAttribute('href')).toContain('variant=1');
  expect(table.getByText(/GBP\s+0.52/)).toBeTruthy();
  fireEvent.change(table.getByRole('combobox', { name: 'Bottle size for New Scent' }), { target: { value: comparisonBottleKey(prices.rows[42][1]) } });
  expect(table.getByRole('link', { name: /GBP\s+41.00/ }).getAttribute('href')).toContain('variant=2');
  expect(table.getByText(/GBP\s+0.41/)).toBeTruthy();
});

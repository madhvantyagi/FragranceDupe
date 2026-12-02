// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { VerifiedCatalog, VerifiedOriginalPage } from '../src/VerifiedCatalog';
import { Bottle } from '../src/components';

vi.mock('../src/auth', () => ({ supabase: null, getAccessToken: vi.fn().mockResolvedValue('test-session-token') }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const original = { id: 'aventus', name: 'Aventus', house: 'Creed', concentration: 'Eau de Parfum', dupe_count: 17, dupe_brand_count: 13 };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

it('links database search results to an original and renders attributed dupes', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({ originals: [original], nextOffset: null }))
    .mockResolvedValueOnce(json({
      original, nextOffset: null, dupes: [{
        listing_id: 1, dupe_brand: 'Dossier', dupe_name: 'Musky Oakmoss', format: 'spray',
        dupe_image_url: 'https://cdn.shopify.com/s/files/1/files/musky-oakmoss.jpg?v=3',
        vendor_rating: 4.4, vendor_count: 2041, rating_method: 'json_ld:review_count',
        mapping_kind: 'brand', claim_url: 'https://dossier.co/products/musky-oakmoss',
        identity_url: 'https://creedboutique.com/products/aventus', dupe_product_url: 'https://www.seller.example/products/musky-oakmoss',
        top_notes: ['Bergamot'], heart_notes: [], base_notes: [], unranked_notes: [],
      }, {
        listing_id: 2, dupe_brand: 'Montagne Parfums', dupe_name: 'Pineapple Intense', format: 'spray',
        dupe_image_url: 'https://images.squarespace-cdn.com/content/v1/example/pineapple.jpg',
        vendor_rating: null, vendor_count: null, rating_method: null,
        mapping_kind: 'brand', claim_url: 'https://montagneparfums.com/parfum/pineapple-intense',
        identity_url: 'https://creedboutique.com/products/aventus', dupe_product_url: 'https://montagneparfums.com/parfum/pineapple-intense',
        top_notes: ['Pineapple'], heart_notes: [], base_notes: [], unranked_notes: [],
      }],
    })));
  const index = render(<VerifiedCatalog initialQuery="Creed Aventus" fallback={<p>Featured catalog</p>} />);
  expect((await screen.findByRole('link', { name: /Creed Aventus/ })).getAttribute('href')).toBe('#/catalog/aventus?q=Creed%20Aventus');
  index.unmount();
  render(<VerifiedOriginalPage id="aventus" />);
  expect(await screen.findByRole('heading', { name: 'Dupes for Aventus' })).toBeTruthy();
  const deck = screen.getByRole('tablist', { name: 'Choose a dupe' });
  expect(within(deck).getAllByRole('tab')).toHaveLength(2);
  const first = within(deck).getByRole('tab', { name: 'View Musky Oakmoss by Dossier' });
  expect(within(first).getByRole('img').getAttribute('loading')).toBe('eager');
  const details = screen.getByRole('tabpanel');
  expect(within(details).getByRole('link', { name: 'Seller-stated inspiration' }).getAttribute('href')).toBe('https://dossier.co/products/musky-oakmoss');
  expect(within(details).getByRole('link', { name: 'Original source' }).getAttribute('href')).toBe('https://creedboutique.com/products/aventus');
  const reviews = within(details).getByRole('region', { name: 'Retailer rating and reviews' });
  expect(within(reviews).getByText('2,041 reviews')).toBeTruthy();
  expect(within(reviews).getByText('4.4')).toBeTruthy();
  expect(within(reviews).getByRole('link', { name: 'See reviews on seller.example' }).getAttribute('href'))
    .toBe('https://www.seller.example/products/musky-oakmoss');
  expect(within(reviews).getByText('Source seller.example.')).toBeTruthy();
  expect(within(details).getByRole('region', { name: 'Fragrance notes' })).toBeTruthy();
  fireEvent.change(screen.getByRole('combobox', { name: 'Filter by brand' }), { target: { value: 'Montagne Parfums' } });
  expect(within(deck).getAllByRole('tab')).toHaveLength(1);
  expect(within(details).getByRole('heading', { name: 'Pineapple Intense' })).toBeTruthy();
  expect(within(details).getByText('Pineapple')).toBeTruthy();
  expect(within(details).getByText('Rating and review count unavailable')).toBeTruthy();
  expect(within(details).getByRole('link', { name: 'Check montagneparfums.com for reviews' }).getAttribute('href'))
    .toBe('https://montagneparfums.com/parfum/pineapple-intense');
});

it('loads resized retailer photos and falls back to the original if a thumbnail fails', () => {
  const originalPhoto = 'https://images.squarespace-cdn.com/content/v1/example/pineapple.jpg';
  const view = render(<Bottle src={originalPhoto} name="Pineapple Intense" />);
  const photo = screen.getByRole('img');
  expect(photo.getAttribute('srcset')).toContain('format=300w 300w');
  expect(photo.getAttribute('loading')).toBe('lazy');
  fireEvent.error(photo);
  expect(screen.getByRole('img').getAttribute('src')).toBe(originalPhoto);
  expect(screen.getByRole('img').hasAttribute('srcset')).toBe(false);
  fireEvent.error(screen.getByRole('img'));
  expect(screen.getByText('Photograph unavailable')).toBeTruthy();
  view.rerender(<Bottle src="https://armaf.com/cdn/shop/files/bottle.webp?v=3&width=900" name="Club de Nuit" />);
  expect(screen.getByRole('img').getAttribute('srcset')).toContain('v=3&width=192 192w');
  fireEvent.load(screen.getByRole('img'));
  expect(screen.getByRole('img').hasAttribute('data-photo-pending')).toBe(false);
});

it('shows bottle cards on later catalog pages and carries the page and search into the detail link', async () => {
  window.history.replaceState(null, '', '#/fragrances?q=Creed');
  const next = { ...original, id: 'ref-example', name: 'Royal Woods', image_url: 'https://example.test/woods.jpg' };
  const fetcher = vi.fn().mockResolvedValueOnce(json({ originals: [original], nextOffset: 24 }))
    .mockResolvedValueOnce(json({ originals: [next], nextOffset: 48 }));
  vi.stubGlobal('fetch', fetcher);
  render(<VerifiedCatalog initialQuery="Creed" fallback={<p>Featured catalog</p>} />);
  expect(await screen.findByRole('img', { name: 'Creed Aventus' })).toBeTruthy();
  const pager = screen.getByRole('navigation', { name: 'Catalog pages' });
  fireEvent.click(within(pager).getByRole('button', { name: 'Next' }));
  const card = await screen.findByRole('link', { name: /View dupes for Creed Royal Woods/ });
  expect(within(card).getByRole('img').getAttribute('src')).toBe(next.image_url);
  expect(card.getAttribute('href')).toBe('#/catalog/ref-example?q=Creed&offset=24');
  expect(window.location.hash).toBe('#/fragrances?q=Creed&offset=24');
  window.history.replaceState(null, '', '#/');
});

it('renders the published bottle photo and its source for an original outside the featured catalog', async () => {
  const image = 'https://image.example.com/royal-oud.jpg';
  const source = 'https://brand.example.com/products/royal-oud';
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({
    original: { ...original, id: 'ref-royal-oud', name: 'Royal Oud', image_url: image, image_source_url: source },
    nextOffset: null,
    dupes: [{
      listing_id: 1, dupe_brand: 'Example', dupe_name: 'Royal Woods', format: 'spray',
      dupe_product_url: 'https://seller.example.com/products/woods',
      identity_url: 'https://reference.example.com/royal-oud',
      top_notes: [], heart_notes: [], base_notes: [], unranked_notes: [],
    }],
  })));
  render(<VerifiedOriginalPage id="ref-royal-oud" />);
  expect((await screen.findByRole('img', { name: 'Creed Royal Oud' })).getAttribute('src')).toBe(image);
  expect(screen.getByRole('link', { name: 'Original photo source' }).getAttribute('href')).toBe(source);
});

it('shows the verified seller market and the seller’s explicit zero-review state', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({
    original,
    nextOffset: null,
    dupes: [{
      listing_id: 3, dupe_brand: 'Swedish Seller', dupe_name: 'Nordic Woods', format: 'spray',
      dupe_image_url: 'https://seller.example/nordic-woods.jpg', market_country: 'SE',
      seller_has_no_reviews: true, vendor_rating: null, vendor_count: null,
      dupe_product_url: 'https://seller.example/products/nordic-woods',
      claim_url: 'https://seller.example/products/nordic-woods', mapping_kind: 'brand',
      identity_url: 'https://creedboutique.com/products/aventus',
      top_notes: [], heart_notes: [], base_notes: [], unranked_notes: [],
    }],
  })));
  render(<VerifiedOriginalPage id="aventus" />);
  const card = await screen.findByRole('tab', { name: /Nordic Woods.*Sells in Sweden/ });
  expect(within(card).getByText('Sells in Sweden')).toBeTruthy();
  expect(within(card).getByRole('img').getAttribute('src')).toBe('https://seller.example/nordic-woods.jpg');
  const details = screen.getByRole('region', { name: 'Retailer rating and reviews' });
  expect(within(details).getByText('No reviews yet at the seller')).toBeTruthy();
  expect(within(details).getByRole('link').getAttribute('href')).toBe('https://seller.example/products/nordic-woods');
});

it('renders the featured catalog on a static host with no API response', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } })));
  render(<VerifiedCatalog initialQuery="" fallback={<p>Featured catalog</p>} />);
  expect(await screen.findByText('Featured catalog')).toBeTruthy();
});

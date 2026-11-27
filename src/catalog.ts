import bottleOffersData from './data/bottle-offers.json';
import core from './data/products-core.json';
import extra from './data/products-extra.json';
import originalsData from './data/originals.json';
import brandsData from './data/brands.json';
import type { Original, Product, Brand } from './types';

export const products: Product[] = [...core, ...extra] as Product[];
export const originals: Original[] = originalsData as Original[];
export const brands: Brand[] = brandsData as Brand[];
export const originalById = Object.fromEntries(originals.map(o => [o.id, o]));
export const productById = Object.fromEntries(products.map(p => [p.id, p]));
export const brandById = Object.fromEntries(brands.map(b => [b.id, b]));
export const forOriginal = (id: string) => products.filter(p => p.originalId === id);
export const money = (value: number | null, decimals = value && value % 1 ? 2 : 0) => value == null ? 'Check price' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: decimals, minimumFractionDigits: decimals }).format(value);
export const checkedDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });

type BottleOffer = { sizeMl: number; price: number; sourceUrl: string; offerCheckedAt: string };
export const extraOffers: Record<string, BottleOffer[]> = bottleOffersData;

export function selectedBottle(product: Product, sizes?: Record<string, number>): Product {
  const size = sizes?.[product.id];
  if (!size || size === product.sizeMl) return product;
  const offer = extraOffers[product.id]?.find(option => option.sizeMl === size);
  if (!offer) return product;
  return {
    ...product, ...offer, available: true,
    priceNote: product.brandId === 'dossier' ? 'Regular single-bottle price before tax and shipping.' : null,
  };
}

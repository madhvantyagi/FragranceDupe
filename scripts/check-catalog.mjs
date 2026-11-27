import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = file => JSON.parse(fs.readFileSync(new URL(`../src/data/${file}`, import.meta.url), 'utf8'));
const originals = read('originals.json');
const brands = read('brands.json');
const products = [...read('products-core.json'), ...read('products-extra.json')];
const unique = (items, label) => assert.equal(new Set(items.map(x => x.id)).size, items.length, `Duplicate ${label} IDs`);
unique(originals, 'original'); unique(brands, 'brand'); unique(products, 'product');
const originalIds = new Set(originals.map(o => o.id));
const brandIds = new Set(brands.map(b => b.id));
const url = value => typeof value === 'string' && /^https:\/\//.test(value);
for (const o of originals) { assert(url(o.sourceUrl), `${o.id}: source`); assert(url(o.image), `${o.id}: photo`); }
for (const p of products) {
  assert(originalIds.has(p.originalId), `${p.id}: original reference`);
  assert(brandIds.has(p.brandId), `${p.id}: brand reference`);
  assert(url(p.sourceUrl) && url(p.mappingSourceUrl) && url(p.image), `${p.id}: source/photo`);
  assert(['brand', 'reported'].includes(p.mappingType), `${p.id}: mapping type`);
  assert(['spray', 'oil'].includes(p.format), `${p.id}: format`);
  assert(p.price === null || (Number.isFinite(p.price) && p.price > 0), `${p.id}: price`);
  assert(p.sizeMl === null || (Number.isFinite(p.sizeMl) && p.sizeMl > 0), `${p.id}: size`);
  assert(p.vendorRating === null || (Number.isFinite(p.vendorRating) && p.vendorRating >= 1 && p.vendorRating <= 5), `${p.id}: retailer mean`);
  assert(p.vendorReviewCount === null || (Number.isInteger(p.vendorReviewCount) && p.vendorReviewCount >= 0), `${p.id}: retailer count`);
  assert(/^\d{4}-\d{2}-\d{2}$/.test(p.checkedAt), `${p.id}: checked date`);
  assert(p.targetVersion && p.description && Array.isArray(p.notes), `${p.id}: metadata`);
}
for (const [id, offers] of Object.entries(read('bottle-offers.json'))) {
  const product = products.find(item => item.id === id);
  assert(product, `Unknown product for offers: ${id}`);
  const sizes = new Set([product.sizeMl]);
  for (const offer of offers) {
    assert(offer.sizeMl > 0 && !sizes.has(offer.sizeMl), `${id}: invalid or duplicate offer size`);
    assert(Number.isFinite(offer.price) && offer.price > 0, `${id}: invalid offer price`);
    assert(url(offer.sourceUrl) && new URL(offer.sourceUrl).origin === new URL(product.sourceUrl).origin, `${id}: incorrect seller`);
    assert(/^\d{4}-\d{2}-\d{2}$/.test(offer.offerCheckedAt), `${id}: missing offer date`);
    sizes.add(offer.sizeMl);
  }
}
for (const id of originalIds) assert(products.some(p => p.originalId === id), `${id}: no alternatives`);
console.log(`Catalog valid: ${originals.length} originals, ${products.length} alternatives, ${brands.length} brands; ${products.filter(p => p.mappingType === 'reported').length} reported relationships are separately labeled.`);

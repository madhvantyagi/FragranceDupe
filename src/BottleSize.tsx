import { extraOffers, productById } from './catalog';
import { useBench } from './context';
import type { Product } from './types';

export function BottleSize({ product }: { product: Product }) {
  const { setBottleSize } = useBench();
  const base = productById[product.id];
  const otherSizes = extraOffers[product.id];
  if (!base?.sizeMl || !otherSizes?.length)
    return <span className="bottle-size-fixed">{product.sizeMl ? `${product.sizeMl} mL` : 'Size unverified'}</span>;
  const sizes = [base.sizeMl, ...otherSizes.map(offer => offer.sizeMl)].sort((a, b) => a - b);
  return <select className="bottle-size-select" aria-label={`Bottle size for ${product.name}`}
    value={product.sizeMl ?? base.sizeMl} onChange={event => setBottleSize(product.id, Number(event.target.value))}>
    {sizes.map(size => <option key={size} value={size}>{size} mL</option>)}
  </select>;
}

import { useState } from 'react';
import type { AriaAttributes, CSSProperties, ReactNode } from 'react';
import { Icon } from './Icon';
import { brandById, forOriginal, money, originalById } from './catalog';
import { averageScore, pricePerMl } from './domain';
import { useBench } from './context';
import type { Original, Product } from './types';
import bottleThumbnails from './data/bottle-thumbnails.json';

export function Link({ to, children, className = '', ...props }: { to: string; children: ReactNode; className?: string; title?: string; 'aria-label'?: string; 'aria-current'?: AriaAttributes['aria-current'] }) {
  return <a href={`#${to}`} className={className} {...props}>{children}</a>;
}
type BottlePhotoProps = { src: string; srcSet?: string; name: string; priority?: boolean; sizes?: string };

function bottleSources(src: string): { src: string; srcSet?: string } {
  if (!src.startsWith('https://')) return { src };
  let url: URL;
  try { url = new URL(src); } catch { return { src }; }
  const shopify = url.hostname === 'cdn.shopify.com' || /^\/cdn\/shop\/(files|products)\//.test(url.pathname);
  const squarespace = url.hostname === 'images.squarespace-cdn.com' || url.hostname === 'static1.squarespace.com';
  if (!shopify && !squarespace) return { src };

  const widths = shopify ? [96, 192, 384, 640, 960] : [100, 300, 500, 750, 1000];
  const variants = widths.map(width => {
    url.searchParams.set(shopify ? 'width' : 'format', shopify ? String(width) : `${width}w`);
    return { src: url.href, width };
  });
  return { src: variants[1].src, srcSet: variants.map(variant => `${variant.src} ${variant.width}w`).join(', ') };
}

function PhotoFallback({ name }: { name: string }) {
  return <span className="photo-fallback"><span>{name}</span><small>Photograph unavailable</small></span>;
}

function BottlePhoto({ src, srcSet, name, priority, sizes }: BottlePhotoProps) {
  const thumbnail = (bottleThumbnails as Record<string, string>)[src];
  const [request, setRequest] = useState<'thumbnail' | 'responsive' | 'original' | 'failed'>(thumbnail ? 'thumbnail' : 'responsive');
  const [loaded, setLoaded] = useState(false);
  if (request === 'failed') return <PhotoFallback name={name} />;
  const sources = request === 'thumbnail' ? { src: thumbnail }
    : request === 'original' ? { src } : srcSet ? { src, srcSet } : bottleSources(src);
  return <img key={request} srcSet={sources.srcSet} sizes={sources.srcSet ? sizes : undefined}
    src={sources.src} alt={name} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : undefined} decoding="async"
    data-photo-pending={loaded ? undefined : ''} onLoad={() => setLoaded(true)}
    onError={() => {
      setLoaded(false);
      setRequest(request === 'thumbnail' ? 'responsive' : sources.srcSet ? 'original' : 'failed');
    }} />;
}

export function Bottle({ src, srcSet, name, className = '', priority = false, sizes = '(max-width: 760px) 44vw, 300px' }: BottlePhotoProps & { className?: string }) {
  return <div className={`bottle-art ${className}`}>
    {src ? <BottlePhoto key={src} src={src} srcSet={srcSet} name={name} priority={priority} sizes={sizes} /> : <PhotoFallback name={name} />}
  </div>;
}
export function Stars({ rating, count, compact = false, precision = 1 }: { rating: number | null; count?: number | null; compact?: boolean; precision?: number }) {
  return <span className={`rating-inline ${compact ? 'compact' : ''}`}>
    <Icon name="star-bold" size={13} />
    {rating != null ? <><strong>{rating.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: precision })}</strong><span className="muted">/5</span></> : <span className="muted">Not verified</span>}
    {count != null && <span className="review-count">({count.toLocaleString('en-US')})</span>}
  </span>;
}
export function SaveButton({ id, className = '' }: { id: string; className?: string }) {
  const { state, saved } = useBench();
  const isSaved = state.saved.includes(id);
  return <button type="button" className={`icon-button save-button ${className} ${isSaved ? 'is-saved' : ''}`} onClick={() => saved(id)} aria-pressed={isSaved} aria-label={isSaved ? 'Remove from saved fragrances' : 'Save fragrance'} title={isSaved ? 'Saved fragrance' : 'Save fragrance'}><Icon name={isSaved ? 'bookmark-bold' : 'bookmark-linear'} size={19} /></button>;
}
export function OriginalCard({ original }: { original: Original }) {
  const alternatives = forOriginal(original.id);
  const prices = alternatives.map(p => p.price).filter((p): p is number => p != null);
  return <Link to={`/fragrance/${original.id}`} className="original-card" aria-label={`Explore ${original.name} alternatives`}>
    <div className="original-art" style={{ '--bottle-accent': original.accent } as CSSProperties}>
      <span className="card-gender">{original.gender}</span>
      <Bottle src={original.image} name={`${original.house} ${original.name}`} />
      <span className="art-footnote">{original.family}</span><span className="round-arrow"><Icon name="arrow-right-up-linear" size={19} /></span>
    </div>
    <div className="original-card-info"><span className="eyebrow muted">{original.house}</span><h3>{original.name}</h3><div className="card-meta"><span>{prices.length ? `From ${money(Math.min(...prices))}` : 'Price unverified'}</span><span className="original-dupe-action">View dupes <Icon name="arrow-right-linear" size={15} /></span></div></div>
  </Link>;
}
export function ProductCard({ product, showOriginal = false }: { product: Product; showOriginal?: boolean }) {
  const { state, compare, rate } = useBench();
  const own = averageScore(state.reviews[product.id]?.scores);
  const brand = brandById[product.brandId];
  const inComparison = state.compare.includes(product.id);
  return <article className="product-card">
    <div className="product-card-art"><Link to={`/product/${product.id}`}><Bottle src={product.image} name={`${brand.name} ${product.name}`} /></Link><SaveButton id={product.id} /><span className="format-label">{product.format === 'oil' ? 'Perfume oil' : product.concentration || 'Fragrance'}</span></div>
    <div className="product-card-body"><div className="product-card-brand"><Link to={`/brand/${brand.id}`}>{brand.name}</Link><span>{product.sizeMl ? `${product.sizeMl} mL` : 'Size varies'}</span></div>
      <Link to={`/product/${product.id}`}><h3>{product.name}</h3></Link>
      {showOriginal && <Link to={`/fragrance/${product.originalId}`} className="inspired-small">For {originalById[product.originalId].name}</Link>}
      <div className="card-price-line"><strong>{money(product.price, product.price && product.price % 1 ? 2 : 0)}</strong><Stars rating={product.vendorRating} count={product.vendorReviewCount} compact /></div>
      <div className="retailer-caption">Retailer rating · {brand.name}</div>
      <div className="personal-line"><span>Your score{own && <small> · {own.count}/6 criteria</small>}</span><button onClick={() => rate(product)}>{own ? `${own.score.toFixed(1)} / 5` : 'Rate this scent'}<Icon name="pen-linear" size={12} /></button></div>
      <Link to={`/product/${product.id}`} className="dupe-read-link">Read details<Icon name="arrow-right-linear" size={17} /></Link>
      <button className={`compare-add ${inComparison ? 'selected' : ''}`} onClick={() => compare(product.id)} aria-pressed={inComparison}><Icon name={inComparison ? 'check-circle-linear' : 'add-circle-linear'} size={17} />{inComparison ? 'Added to compare' : 'Add to compare'}</button>
    </div>
  </article>;
}
export function ProductRows({ items }: { items: Product[] }) {
  const { state, compare, rate } = useBench();
  return <div className="product-rows" role="region" aria-label="Fragrance alternatives">
    <div className="product-row product-row-head"><span>THE ALTERNATIVE</span><span>PRICE / SIZE</span><span>RETAILER RATING</span><span>YOUR SCORE</span><span>COMPARE</span></div>
    {items.map(p => {
      const own = averageScore(state.reviews[p.id]?.scores);
      const selected = state.compare.includes(p.id);
      return <div className={`product-row ${selected ? 'row-selected' : ''}`} key={p.id}>
        <div className="product-row-identity"><Link to={`/product/${p.id}`} className="row-art-link"><Bottle src={p.image} name={p.name} /></Link><div><Link to={`/brand/${p.brandId}`} className="row-brand">{brandById[p.brandId].name}</Link><Link to={`/product/${p.id}`} className="row-product-name">{p.name}</Link><span className="row-subtitle">{p.concentration || 'Fragrance'} · {p.format === 'oil' ? 'Oil' : p.mappingType === 'brand' ? 'Declared inspiration' : 'Reported similarity'}</span></div></div>
        <div className="row-price"><strong>{money(p.price, p.price && p.price % 1 ? 2 : 0)}</strong><span>{p.sizeMl ? `${p.sizeMl} mL` : 'Size unverified'}{pricePerMl(p) != null ? ` · ${money(pricePerMl(p), 2)}/mL` : ''}</span>{p.available === false && <small>Currently unavailable</small>}</div>
        <div className="row-vendor"><Stars rating={p.vendorRating} count={p.vendorReviewCount} /><span>on {brandById[p.brandId].name}</span></div>
        <button className="row-own" onClick={() => rate(p)}>{own ? <strong>{own.score.toFixed(1)}<small>/5</small></strong> : <span>Not rated <Icon name="pen-linear" size={12} /></span>}<small>{own ? `${own.count} criteria · edit` : 'Rate this scent'}</small></button>
        <button className={`row-compare ${selected ? 'selected' : ''}`} onClick={() => compare(p.id)} aria-label={`${selected ? 'Remove' : 'Compare'} ${p.name}`} aria-pressed={selected}><Icon name={selected ? 'check-circle-linear' : 'add-circle-linear'} size={24} /></button>
      </div>;
    })}
  </div>;
}
export function SectionHead({ label, title, description, children }: { label?: string; title: ReactNode; description?: string; children?: ReactNode }) {
  return <div className="section-head"><div>{label && <p className="eyebrow copper">{label}</p>}<h2>{title}</h2>{description && <p className="section-description">{description}</p>}</div>{children && <div className="section-head-side">{children}</div>}</div>;
}
export function EmptyState({ title, text, to = '/fragrances', action = 'Find dupes', onAction }: { title: string; text: string; to?: string; action?: string; onAction?: () => void }) {
  return <div className="empty-state"><h3>{title}</h3><p>{text}</p>{onAction ? <button type="button" className="button outline" onClick={onAction}>{action}<Icon name="arrow-right-linear" size={17} /></button> : <Link to={to} className="button outline">{action}<Icon name="arrow-right-linear" size={17} /></Link>}</div>;
}
export function SourceNote({ children }: { children?: ReactNode }) { return <p className="source-note"><Icon name="info-circle-linear" size={16} /><span>{children || 'Prices checked Nov 17–18, 2026. Retailer ratings checked Nov 17. Prices in USD before tax and shipping.'}</span></p>; }

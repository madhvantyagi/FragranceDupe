import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from './components';
import { forOriginal, money, originalById, selectedBottle } from './catalog';
import { DupeDeck, StudioDupeFilters } from './DupeDeck';
import { DupeDetail, DupeNotes, RetailerReviews } from './DupeFacts';
import { useBench } from './context';
import { Icon } from './Icon';
import { ComparisonSelection, DupeMembership } from './Workbench';
import { CollectionAction } from './CollectionAction';
import { collectionDupe, collectionOriginal } from './collection-fragrances';
import { canSearch, catalogSearchPath, CATALOG_ROOT, useCatalog } from './catalog-api';
import type { CatalogIndex, CatalogOriginal } from './catalog-api';
import type { Product } from './types';
import originalPhotos from './data/original-photos.json';

interface CatalogDupe {
  listing_id: number; dupe_brand: string; dupe_name: string; dupe_product_url: string;
  dupe_image_url: string | null; mapping_kind: 'brand' | 'reported'; claim_url: string; identity_url: string;
  format: 'spray' | 'oil' | 'multiple'; vendor_rating: number | null; vendor_count: number | null;
  rating_method: string | null; top_notes: string[]; heart_notes: string[]; base_notes: string[]; unranked_notes: string[];
  original_edition_unspecified?: boolean;
}
type Detail = { original: CatalogOriginal; dupes: CatalogDupe[]; nextOffset: number | null };
const PAGE_SIZE = 24;

function Pages({ offset, next, change }: { offset: number; next: number | null; change: (value: number) => void }) {
  if (!offset && next == null) return null;
  return <nav className="verified-pages" aria-label="Catalog pages">
    <button className="button outline" disabled={!offset} onClick={() => change(Math.max(0, offset - PAGE_SIZE))}>Previous</button>
    <span>Page {Math.floor(offset / PAGE_SIZE) + 1}</span>
    <button className="button outline" disabled={next == null} onClick={() => { if (next != null) change(next); }}>Next</button>
  </nav>;
}

export function VerifiedCatalog({ initialQuery, fallback }: { initialQuery: string; fallback: ReactNode }) {
  const [query, setQuery] = useState(initialQuery.slice(0, 160));
  const [offset, setOffset] = useState(0);
  const searching = canSearch(query);
  const path = searching ? catalogSearchPath(query, offset) : null;
  const { result, available, retry } = useCatalog<CatalogIndex>(path, query ? 180 : 0);
  if (result?.status === 'disabled' || (!available && result?.status === 'error')) return fallback;
  const items = result?.data;
  return <div className="container verified-catalog">
    <header className="page-heading explore-heading"><h1>Find fragrance dupes</h1></header>
    <div className="explore-controls"><label className="explore-search">
      <Icon name="magnifer-linear" size={21} />
      <input autoComplete="off" maxLength={160} value={query}
        onChange={event => { setQuery(event.target.value); setOffset(0); }}
        aria-label="Search original fragrances" placeholder="Search a perfume, house, or edition" />
      {query && <button onClick={() => { setQuery(''); setOffset(0); }} aria-label="Clear search"><Icon name="close-circle-linear" size={20} /></button>}
    </label></div>
    <div aria-live="polite">
      {!searching && <p className="verified-status">Type at least two letters to search.</p>}
      {searching && !result && <p className="verified-status">Searching the catalog…</p>}
      {(result?.status === 'error' || result?.status === 'missing' || result?.status === 'limited') && <p className="verified-status">
        {result.status === 'limited' ? 'Too many searches. Wait a moment and try again.' : 'The catalog is temporarily unavailable.'}{' '}
        <button className="text-link" onClick={retry}>Try again</button>
      </p>}
      {result?.stale && <p className="verified-status">Showing recently cached results.</p>}
      {items && !items.originals.length && <p className="verified-status">No originals match this search.</p>}
    </div>
    {items && <><ul className="verified-originals">
      {items.originals.map(original => <li key={original.id}><Link to={`/catalog/${original.id}${query.trim() ? '?q=' + encodeURIComponent(query.trim()) : ''}`} className="verified-original"
        aria-label={`${original.house} ${original.name}, ${original.concentration || 'edition unspecified'}, ${original.dupe_count} ${original.dupe_count === 1 ? 'dupe listing' : 'dupe listings'}`}>
        <div><small>{original.house}</small><strong>{original.name}</strong><span>{original.concentration || 'Edition unspecified'}</span></div>
        <span className="verified-original-total">{original.dupe_count} {original.dupe_count === 1 ? 'listing' : 'listings'} <Icon name="arrow-right-linear" size={16} /></span>
      </Link></li>)}
    </ul><Pages offset={offset} next={items.nextOffset} change={setOffset} /></>}
  </div>;
}

export function VerifiedOriginalPage({ id, fallback }: { id: string; fallback?: ReactNode }) {
  const [offset, setOffset] = useState(0);
  const { result, retry } = useCatalog<Detail>(`${CATALOG_ROOT}/${encodeURIComponent(id)}?offset=${offset}`);
  const detail = result?.data;
  const canonicalId = detail?.original.id;
  useEffect(() => {
    if (!canonicalId || canonicalId === id) return;
    const [path, query] = window.location.hash.split('?');
    if (path !== `#/catalog/${id}` && path !== `#/fragrance/${id}`) return;
    window.history.replaceState(window.history.state, '', `#/catalog/${encodeURIComponent(canonicalId)}${query ? '?' + query : ''}`);
  }, [id, canonicalId]);
  if (fallback && (result?.status === 'disabled' || result?.status === 'missing')) return fallback;
  const query = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('q');
  const back = query ? '/fragrances?q=' + encodeURIComponent(query) : '/fragrances';
  return <div className="container studio-page verified-catalog">
    <div className="breadcrumb"><Link to={back}>Find dupes</Link>{detail && <><Icon name="alt-arrow-right-linear" size={13} /><span>{detail.original.name}</span></>}</div>
    {!result && <p className="verified-status" role="status">Loading this fragrance…</p>}
    {result?.status === 'missing' && <p className="verified-status">This original has no published dupes in the verified catalog.</p>}
    {(result?.status === 'error' || result?.status === 'disabled' || result?.status === 'limited') && <p className="verified-status">The catalog is temporarily unavailable. <button className="text-link" onClick={retry}>Try again</button></p>}
    {result?.stale && <p className="verified-status">Showing recently cached results.</p>}
    {detail && <>
      <VerifiedDupeCollection key={offset} detail={detail} />
      <Pages offset={offset} next={detail.nextOffset} change={setOffset} />
    </>}
  </div>;
}

function VerifiedDupeCollection({ detail }: { detail: Detail }) {
  const bench = useBench();
  const original = detail.original;
  const unspecifiedCount = original.edition_unspecified_count ?? 0;
  const reference = originalById[original.id];
  const photo = (originalPhotos as Record<string, { sourceUrl: string; image: string }>)[original.id];
  const publishedPhoto = original.image_url;
  const curated = new Map(forOriginal(original.id).map(product => [product.sourceUrl, product]));
  const items = detail.dupes.map(dupe => {
    const match = curated.get(dupe.dupe_product_url);
    const offer = match?.format === dupe.format ? selectedBottle(match, bench?.state.bottleSizes) : null;
    return {
      id: `listing-${dupe.listing_id}`, name: dupe.dupe_name, brand: dupe.dupe_brand,
      image: dupe.dupe_image_url || offer?.image || '', format: dupe.format,
      price: offer?.price ?? null, sizeMl: offer?.sizeMl ?? null, offer, dupe,
    };
  });

  return <>
    <header className="studio-heading"><div>
      <h1>Dupes for <span>{original.name}</span></h1>
      <p className="catalog-listing-total">{original.concentration || 'Edition unspecified'} · {original.dupe_count} {original.dupe_count === 1 ? 'listing' : 'listings'} from {original.dupe_brand_count} {original.dupe_brand_count === 1 ? 'brand' : 'brands'}</p>
      {unspecifiedCount > 0 && <p className="catalog-listing-total">{unspecifiedCount === 1
        ? 'One listing names this fragrance without specifying the edition.'
        : `${unspecifiedCount} listings name this fragrance without specifying the edition.`}</p>}
    </div><CollectionAction fragrance={collectionOriginal(original)} className="button outline studio-collection-action" /></header>
    <StudioDupeFilters items={items}>{(matches, reset) => <>
      {bench && reference && <ComparisonSelection original={original} />}
      <DupeDeck original={{ ...original, image: photo?.image || publishedPhoto || reference?.image,
        sourceUrl: photo?.sourceUrl || original.image_source_url || reference?.sourceUrl || detail.dupes[0]?.identity_url,
        sourceLabel: photo ? undefined : original.image_source_url ? 'Original photo source'
          : reference ? undefined : 'Original fragrance source',
        officialPhoto: Boolean(photo) }}
        items={matches} onReset={reset}
        membership={item => bench && item.offer
          ? <DupeMembership id={item.offer.id} name={item.name} />
          : <a className="catalog-card-source" href={item.dupe.dupe_product_url} target="_blank" rel="noreferrer">
            View product <Icon name="arrow-right-up-linear" size={15} />
          </a>}
        renderDetails={item => <VerifiedDupeDetails key={item.id} dupe={item.dupe} original={original}
          price={item.price} sizeMl={item.sizeMl} offer={item.offer} />}
      />
    </>}</StudioDupeFilters>
  </>;
}

function VerifiedDupeDetails({ dupe, original, price, sizeMl, offer }: {
  dupe: CatalogDupe; original: CatalogOriginal; price: number | null; sizeMl: number | null; offer: Product | null;
}) {
  const notes = [...new Set([...dupe.top_notes, ...dupe.heart_notes, ...dupe.base_notes, ...dupe.unranked_notes])];
  const format = dupe.format === 'oil' ? 'Perfume oil' : dupe.format === 'multiple' ? 'Multiple formats' : 'Spray';

  return <DupeDetail name={dupe.dupe_name} brand={dupe.dupe_brand}
    reference={`${dupe.mapping_kind === 'brand' ? 'Brand-declared inspiration' : 'Reported similarity'} · ${original.name}${dupe.original_edition_unspecified ? ' · Edition unspecified' : ''}`}
    offer={<>{price != null && <strong>{money(price)}{sizeMl != null && <> / {sizeMl} mL</>}</strong>}<span>{format}</span></>}
    reviews={<RetailerReviews brand={dupe.dupe_brand} url={dupe.dupe_product_url} rating={dupe.vendor_rating}
      count={dupe.vendor_count} kind={dupe.rating_method?.endsWith('rating_count') ? 'rating' : 'review'} />}>
      <DupeNotes notes={notes} />
      <div className="active-actions">
        <a className="button chalk" href={dupe.dupe_product_url} target="_blank" rel="noreferrer">View product <Icon name="arrow-right-up-linear" size={16} /></a>
        {offer && <Link className="button light-outline" to={`/product/${offer.id}`}>Product details <Icon name="arrow-right-linear" size={17} /></Link>}
        <CollectionAction className="button light-outline" fragrance={offer ? collectionDupe(offer) : {
          kind: 'listing', id: String(dupe.listing_id), name: dupe.dupe_name, house: dupe.dupe_brand,
          edition: format, image: dupe.dupe_image_url || '', sourceUrl: dupe.dupe_product_url,
        }} />
      </div>
      <div className="catalog-dupe-sources">
        <a href={dupe.claim_url} target="_blank" rel="noreferrer">{dupe.mapping_kind === 'brand' ? 'Seller-stated inspiration' : 'Published comparison'}</a>
        <a href={dupe.identity_url} target="_blank" rel="noreferrer">Original source</a>
      </div>
  </DupeDetail>;
}

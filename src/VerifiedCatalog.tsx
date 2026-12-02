import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from './components';
import { forOriginal, money, originalById, selectedBottle } from './catalog';
import { DupeDeck, StudioDupeFilters } from './DupeDeck';
import { DupeDetail, DupeNotes, RetailerReviews } from './DupeFacts';
import { useBench } from './context';
import { Icon } from './Icon';
import { OriginalBrowseCard } from './OriginalBrowseCard';
import { ComparisonSelection, DupeMembership } from './Workbench';
import { CollectionAction } from './CollectionAction';
import { collectionDupe, collectionOriginal } from './collection-fragrances';
import { canSearch, catalogSearchPath, CATALOG_ROOT, useCatalog } from './catalog-api';
import type { CatalogIndex, CatalogOriginal } from './catalog-api';
import type { Product } from './types';
import originalPhotos from './data/original-photos.json';
import { offerPrice, preferredOffers, usePublishedOffers } from './published-offers';

interface CatalogDupe {
  listing_id: number; dupe_brand: string; dupe_name: string; dupe_product_url: string;
  dupe_image_url: string | null; mapping_kind: 'brand' | 'reported'; claim_url: string; identity_url: string;
  format: 'spray' | 'oil' | 'multiple'; vendor_rating: number | null; vendor_count: number | null;
  rating_method: string | null; top_notes: string[]; heart_notes: string[]; base_notes: string[]; unranked_notes: string[];
  original_edition_unspecified?: boolean;
  market_country?: string | null;
  seller_has_no_reviews?: boolean;
}
type Detail = { original: CatalogOriginal; dupes: CatalogDupe[]; nextOffset: number | null };
const PAGE_SIZE = 24;

function Pages({ offset, next, change, atTop = false }: {
  offset: number; next: number | null; change: (value: number) => void; atTop?: boolean;
}) {
  if (!offset && next == null) return null;
  return <nav className={`verified-pages${atTop ? ' verified-pages-top' : ''}`}
    aria-label={atTop ? 'Catalog pages above results' : 'Catalog pages'}>
    <button type="button" className="button outline" disabled={!offset}
      onClick={() => change(Math.max(0, offset - PAGE_SIZE))}>Previous</button>
    <span aria-current="page">Page {Math.floor(offset / PAGE_SIZE) + 1}</span>
    <button type="button" className="button outline" disabled={next == null}
      onClick={() => { if (next != null) change(next); }}>Next</button>
  </nav>;
}

export function browseOffset(value: string | null) {
  const offset = Number(value);
  return Number.isInteger(offset) && offset >= 0 && offset <= 10000 && offset % PAGE_SIZE === 0 ? offset : 0;
}

function browseContext(query: string, offset: number) {
  const params = [];
  if (query.trim()) params.push(`q=${encodeURIComponent(query.trim().slice(0, 160))}`);
  if (offset > 0) params.push(`offset=${offset}`);
  return params.length ? '?' + params.join('&') : '';
}

export function VerifiedCatalog({ initialQuery, initialOffset = 0, fallback }: {
  initialQuery: string; initialOffset?: number; fallback: ReactNode;
}) {
  const [query, setQuery] = useState(initialQuery.slice(0, 160));
  const [offset, setOffset] = useState(initialOffset);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const searching = canSearch(query);
  const path = searching ? catalogSearchPath(query, offset) : null;
  const { result, available, retry } = useCatalog<CatalogIndex>(path, query ? 180 : 0);
  if (result?.status === 'disabled' || (!available && result?.status === 'error')) return fallback;
  const items = result?.data;
  function changeQuery(next: string) {
    setQuery(next);
    setOffset(0);
    window.history.replaceState(window.history.state, '', '/#/fragrances' + browseContext(next, 0));
  }
  function changePage(next: number) {
    setOffset(next);
    window.history.replaceState(window.history.state, '', '/#/fragrances' + browseContext(query, next));
    resultsHeading.current?.focus({ preventScroll: true });
    resultsHeading.current?.scrollIntoView?.({ block: 'start' });
  }
  return <div className="container verified-catalog catalog-browse">
    <header className="page-heading explore-heading"><h1>Find fragrance dupes</h1></header>
    <div className="explore-controls"><label className="explore-search">
      <Icon name="magnifer-linear" size={21} />
      <input autoComplete="off" maxLength={160} value={query}
        onChange={event => changeQuery(event.target.value)}
        aria-label="Search original fragrances" placeholder="Search a perfume, house, or edition" />
      {query && <button type="button" onClick={() => changeQuery('')} aria-label="Clear search"><Icon name="close-circle-linear" size={20} /></button>}
    </label></div>
    <h2 className="catalog-results-heading" ref={resultsHeading} tabIndex={-1}>Original fragrances</h2>
    <div aria-live="polite">
      {searching && !result && <p className="verified-status">Loading fragrances…</p>}
      {!searching && <p className="verified-status">Type at least two letters to search.</p>}
      {(result?.status === 'error' || result?.status === 'missing' || result?.status === 'limited') && <p className="verified-status">
        {result.status === 'limited' ? 'Too many searches. Wait a moment and try again.' : 'The catalog is temporarily unavailable.'}{' '}
        <button className="text-link" onClick={retry}>Try again</button>
      </p>}
      {result?.stale && <p className="verified-status">Showing recently cached results.</p>}
      {items && !items.originals.length && <p className="verified-status">No originals match this search.</p>}
    </div>
    {items && <>
      <Pages offset={offset} next={items.nextOffset} change={changePage} atTop />
      {items.originals.length > 0 && <ul className="index-rows verified-originals" aria-label="Original fragrance results">
        {items.originals.map((original, index) => <li key={original.id}>
          <OriginalBrowseCard original={original} className="verified-original" to={`/catalog/${original.id}${browseContext(query, offset)}`}
            description={original.concentration || 'Edition unspecified'} count={original.dupe_count} priority={index < 2} />
        </li>)}
      </ul>}
      <Pages offset={offset} next={items.nextOffset} change={changePage} />
    </>}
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
  const { hash, search } = window.location;
  const params = new URLSearchParams(hash.startsWith('#/') ? hash.split('?')[1] : search);
  const back = '/fragrances' + browseContext(params.get('q') ?? '', browseOffset(params.get('offset')));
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
  const approvedOffers = usePublishedOffers(detail.dupes.map(dupe => dupe.listing_id)).rows;
  const items = detail.dupes.map(dupe => {
    const match = curated.get(dupe.dupe_product_url);
    const offer = match?.format === dupe.format ? selectedBottle(match, bench?.state.bottleSizes) : null;
    const published = preferredOffers(approvedOffers[dupe.listing_id] ?? [], dupe.format)[0];
    const id = `listing-${dupe.listing_id}`;
    const curatedSelected = offer && bench?.state.compare.includes(offer.id);
    const listingSelected = bench?.state.compare.includes(id);
    return {
      id, name: dupe.dupe_name, brand: dupe.dupe_brand,
      image: dupe.dupe_image_url || offer?.image || '', format: dupe.format,
      marketCountry: dupe.market_country,
      price: published?.price ?? offer?.price ?? null, sizeMl: published?.size_ml ?? offer?.sizeMl ?? null,
      currency: published?.currency, sellerUrl: published?.offer_url, offer, dupe,
      compareId: curatedSelected ? offer.id : published || listingSelected ? id : offer?.id ?? id,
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
    <StudioDupeFilters items={items} mobileDisclosure>{(matches, reset) => <>
      {bench && <ComparisonSelection original={original} />}
      <DupeDeck original={{ ...original, image: photo?.image || publishedPhoto || reference?.image,
        sourceUrl: photo?.sourceUrl || original.image_source_url || reference?.sourceUrl || detail.dupes[0]?.identity_url,
        sourceLabel: photo ? undefined : original.image_source_url ? 'Original photo source'
          : reference ? undefined : 'Original fragrance source',
        officialPhoto: Boolean(photo) }}
        items={matches} onReset={reset}
        membership={item => bench
          ? <DupeMembership id={item.compareId} name={item.name} saveId={item.offer?.id} />
          : <a className="catalog-card-source" href={item.dupe.dupe_product_url} target="_blank" rel="noreferrer">
            View product <Icon name="arrow-right-up-linear" size={15} />
          </a>}
        renderDetails={item => <VerifiedDupeDetails key={item.id} dupe={item.dupe} original={original}
          price={item.price} sizeMl={item.sizeMl} currency={item.currency} sellerUrl={item.sellerUrl} offer={item.offer} />}
      />
    </>}</StudioDupeFilters>
  </>;
}

function VerifiedDupeDetails({ dupe, original, price, sizeMl, currency, sellerUrl, offer }: {
  dupe: CatalogDupe; original: CatalogOriginal; price: number | null; sizeMl: number | null; offer: Product | null;
  currency?: string; sellerUrl?: string;
}) {
  const notes = [...new Set([...dupe.top_notes, ...dupe.heart_notes, ...dupe.base_notes, ...dupe.unranked_notes])];
  const format = dupe.format === 'oil' ? 'Perfume oil' : dupe.format === 'multiple' ? 'Multiple formats' : 'Spray';

  return <DupeDetail name={dupe.dupe_name} brand={dupe.dupe_brand}
    reference={`${dupe.mapping_kind === 'brand' ? 'Brand-declared inspiration' : 'Reported similarity'} · ${original.name}${dupe.original_edition_unspecified ? ' · Edition unspecified' : ''}`}
    offer={<>{price != null && <strong>{currency ? offerPrice(price, currency) : money(price)}{sizeMl != null && <> / {sizeMl} mL</>}</strong>}<span>{format}</span></>}
    reviews={<RetailerReviews url={dupe.dupe_product_url} rating={dupe.vendor_rating}
      count={dupe.vendor_count} kind={dupe.rating_method?.endsWith('rating_count') ? 'rating' : 'review'}
      sellerHasNoReviews={dupe.seller_has_no_reviews} />}>
      <DupeNotes notes={notes} />
      <div className="active-actions">
        <a className="button chalk" href={sellerUrl ?? dupe.dupe_product_url} target="_blank" rel="noreferrer">View product <Icon name="arrow-right-up-linear" size={16} /></a>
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

import { useEffect, useRef, useState } from 'react';
import { BRAND_LISTING_PAGE_SIZE, readCatalogBrand, readCatalogBrands } from './catalog-api';
import { Bottle, Link } from './components';
import { searchMatches } from './domain';
import { Icon } from './Icon';
import { SellerMarket } from './SellerMarket';
import './brand-catalog-mobile.css';

function brandPath(name?: string, query = '', offset = 0) {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (offset) params.set('offset', String(offset));
  const path = name ? `/brands/${encodeURIComponent(name)}` : '/brands';
  return params.size ? `${path}?${params}` : path;
}

function brandDirectoryQuery(search: URLSearchParams) {
  return (search.get('q') ?? '').slice(0, 100);
}

function brandName(encoded: string) {
  try {
    const name = decodeURIComponent(encoded);
    return name.trim() && name.length <= 160 ? name : null;
  } catch {
    return null;
  }
}

export default function CatalogBrands({ encodedName }: { encodedName?: string }) {
  const { hash, search } = window.location;
  const params = new URLSearchParams(hash.startsWith('#/') ? hash.split('?')[1] : search);
  const query = brandDirectoryQuery(params);
  if (encodedName === undefined) return <BrandDirectory initialQuery={query} />;
  const name = brandName(encodedName);
  const offset = Number(params.get('offset'));
  const initialOffset = Number.isSafeInteger(offset) && offset >= 0 && offset <= 10000 && offset % BRAND_LISTING_PAGE_SIZE === 0 ? offset : 0;
  return name ? <PublishedBrand name={name} directoryQuery={query} initialOffset={initialOffset} /> : <section className="container brand-catalog">
    <h1>Brand not found</h1><Link to="/brands">Browse all dupe brands</Link>
  </section>;
}

function BrandDirectory({ initialQuery }: { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [brands, setBrands] = useState<Awaited<ReturnType<typeof readCatalogBrands>>>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function syncSearch() {
      const [path, queryString] = window.location.hash.split('?');
      if (path === '#/brands') setQuery(brandDirectoryQuery(new URLSearchParams(queryString)));
    }
    window.addEventListener('hashchange', syncSearch);
    return () => window.removeEventListener('hashchange', syncSearch);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    readCatalogBrands(controller.signal).then(data => {
      if (!controller.signal.aborted) setBrands(data);
    }, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt]);

  function updateQuery(value: string) {
    setQuery(value);
    window.history.replaceState(window.history.state, '', '#' + brandPath(undefined, value));
  }

  const shown = brands?.filter(brand => searchMatches(brand.name, query));
  return <section className="container brand-catalog brand-catalog-index">
    <header className="page-heading">
      <h1>Dupe brands</h1>
      {brands && <p>{brands.length} {brands.length === 1 ? 'brand' : 'brands'}</p>}
    </header>
    {brands && <div className="brand-search-bar">
      <div className="filter-search brand-catalog-search">
        <Icon name="magnifer-linear" size={18} />
        <input ref={search} type="search" aria-label="Search dupe brands" placeholder="Search dupe brands"
          maxLength={100} value={query} onChange={event => updateQuery(event.target.value)} />
        {query && <button type="button" className="brand-clear-search" aria-label="Clear brand search"
          onClick={() => { updateQuery(''); search.current?.focus(); }}>
          <Icon name="close-circle-linear" size={18} />
        </button>}
      </div>
      {query.trim() && <p className="brand-search-count" role="status">
        {shown?.length ? `${shown.length} ${shown.length === 1 ? 'match' : 'matches'}` : 'No brands match your search.'}
      </p>}
    </div>}
    {!brands && <p role="status">{failed ? <>Brands are temporarily unavailable.{' '}
      <button className="text-link" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>Try again</button>
    </> : 'Loading dupe brands…'}</p>}
    {shown && shown.length > 0 && <ul className="brand-catalog-directory" aria-label="Published dupe brands">
      {shown.map(brand => <li key={brand.name}>
        <Link to={brandPath(brand.name, query)}>
          <h2>{brand.name}</h2>
          <span className="brand-directory-count">{brand.count.toLocaleString('en-US')} {brand.count === 1 ? 'dupe' : 'dupes'}</span>
          <Icon name="alt-arrow-right-linear" size={16} />
        </Link>
      </li>)}
    </ul>}
  </section>;
}

function PublishedBrand({ name, directoryQuery, initialOffset }: { name: string; directoryQuery: string; initialOffset: number }) {
  const [offset, setOffset] = useState(initialOffset);
  const [loaded, setLoaded] = useState<{ offset: number; data: Awaited<ReturnType<typeof readCatalogBrand>> }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    readCatalogBrand(name, offset, controller.signal).then(result => {
      if (!controller.signal.aborted) setLoaded({ offset, data: result });
    }, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [name, offset, attempt]);

  function changePage(next: number) {
    setOffset(next);
    window.history.replaceState(window.history.state, '', '#' + brandPath(name, directoryQuery, next));
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }

  const data = loaded?.offset === offset ? loaded?.data : undefined;
  const count = loaded?.data.count ?? 0;
  return <section className="container brand-catalog brand-catalog-detail">
    <Link to={brandPath(undefined, directoryQuery)} className="brand-catalog-back"><Icon name="arrow-left-linear" size={16} /> All dupe brands</Link>
    <header className="page-heading"><h1 ref={heading} tabIndex={-1}>{name}</h1>
      {count > 0 && <p>{count.toLocaleString('en-US')} {count === 1 ? 'dupe' : 'dupes'}</p>}
    </header>
    {(offset > 0 || count > BRAND_LISTING_PAGE_SIZE) && <nav className="verified-pages brand-catalog-pager" aria-label="Brand listings pages">
      <button type="button" className="button outline" disabled={offset === 0}
        onClick={() => { setFailed(false); changePage(Math.max(0, offset - BRAND_LISTING_PAGE_SIZE)); }}>Previous</button>
      <span aria-live="polite">Page {1 + offset / BRAND_LISTING_PAGE_SIZE}</span>
      <button type="button" className="button outline" disabled={!data || offset + BRAND_LISTING_PAGE_SIZE >= count}
        onClick={() => changePage(offset + BRAND_LISTING_PAGE_SIZE)}>Next</button>
    </nav>}
    {!data && <p role="status">{failed ? <>Brand listings are temporarily unavailable.{' '}
      <button className="text-link" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>Try again</button>
    </> : 'Loading fragrances…'}</p>}
    {data?.count === 0 && <p role="status">This brand has no published dupes.</p>}
    {data && data.listings.length > 0 && <ul className="note-fragrances" aria-label={`${name} dupes`}>
      {data.listings.map(listing => <li key={listing.listing_id}>
        <Bottle src={listing.dupe_image_url ?? ''} name={listing.dupe_name} sizes="(max-width: 560px) 96px, 250px" />
        <div className="note-fragrance-copy">
          <h2>{listing.dupe_name}</h2>
          <SellerMarket country={listing.market_country} />
          <Link className="brand-original-link" to={`/catalog/${listing.original_id}`}>
            Compare with {data.originals.get(listing.original_id) ?? 'the original'}
          </Link>
          {listing.dupe_product_url.startsWith('https://') && <a className="note-product-link" href={listing.dupe_product_url}
            target="_blank" rel="noreferrer">Seller listing <Icon name="arrow-right-up-linear" size={14} /></a>}
        </div>
      </li>)}
    </ul>}
  </section>;
}

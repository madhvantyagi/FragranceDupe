import { useEffect, useRef, useState } from 'react';
import { originals, products, brandById } from './catalog';
import { searchMatches } from './domain';
import { Bottle, Link } from './components';
import { Icon } from './Icon';
import { canSearch, catalogSearchPath, useCatalog } from './catalog-api';
import type { CatalogIndex } from './catalog-api';

export default function SearchDialog({ close }: { close: () => void }) {
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { const el = ref.current!; el.showModal(); input.current?.focus(); const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { el.close(); document.body.style.overflow = old; }; }, []);
  const search = query.trim();
  const eligible = !!search && canSearch(search);
  const { result } = useCatalog<CatalogIndex>(eligible ? catalogSearchPath(search) : null, 180);
  const live = result?.data?.originals.slice(0, 5);
  const useFeatured = !search || result?.status === 'disabled';
  const matchedOriginals = useFeatured ? originals.filter(o => searchMatches(`${o.house} ${o.name}`, search)).slice(0, search ? 5 : 4) : [];
  const matchedProducts = eligible ? products.filter(p => searchMatches(`${p.name} ${brandById[p.brandId].name}`, search)).slice(0, 3) : [];
  const resultsPath = `/fragrances?q=${encodeURIComponent(search)}`;
  return <dialog ref={ref} className="search-dialog" onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }} aria-labelledby="search-label"><div className="search-dialog-inner">
    <div className="search-dialog-input"><Icon name="magnifer-linear" size={24} /><label htmlFor="global-search" id="search-label" className="sr-only">Search fragrances and alternatives</label><input id="global-search" ref={input} autoComplete="off" maxLength={160} placeholder="Search an original, house, or edition…" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && eligible && !e.nativeEvent.isComposing) { window.location.hash = resultsPath; close(); } }} /><button onClick={close} className="escape-button" aria-label="Close search">ESC</button></div>
    <div className="search-results" onClick={e => { if ((e.target as HTMLElement).closest('a')) close(); }}>
      <p className="eyebrow muted">{search ? 'Original fragrances' : 'Popular originals'}</p>
      <div aria-live="polite">
        {search && !eligible && <p>Type at least two letters to search.</p>}
        {eligible && !result && <p>Searching the catalog…</p>}
        {(result?.status === 'error' || result?.status === 'limited') && <p>The catalog is temporarily unavailable.</p>}
        {((live && !live.length) || (useFeatured && search && !matchedOriginals.length)) && <p>No matching original fragrances.</p>}
      </div>
      {live?.map(o => <Link key={o.id} to={`/catalog/${o.id}?q=${encodeURIComponent(search)}`} className="search-result live-search-result"
        aria-label={`${o.house} ${o.name}, ${o.concentration || 'edition unspecified'}`}><span><small>{o.house}</small><strong>{o.name}</strong><small>{o.concentration || 'Edition unspecified'}</small></span><span className="search-result-meta">{o.dupe_count} {o.dupe_count === 1 ? 'listing' : 'listings'}<Icon name="arrow-right-linear" size={17} /></span></Link>)}
      {matchedOriginals.map(o => <Link key={o.id} to={`/fragrance/${o.id}`} className="search-result"><Bottle src={o.image} name={o.name} /><span><small>{o.house}</small><strong>{o.name}</strong></span><span className="search-result-meta">{products.filter(p => p.originalId === o.id).length} alternatives<Icon name="arrow-right-linear" size={17} /></span></Link>)}
      {matchedProducts.length > 0 && <p className="eyebrow muted result-subheading">Featured dupes</p>}
      {matchedProducts.map(p => <Link key={p.id} to={`/product/${p.id}`} className="search-result"><Bottle src={p.image} name={p.name} /><span><small>{brandById[p.brandId].name}</small><strong>{p.name}</strong></span><Icon name="arrow-right-linear" size={17} /></Link>)}
    </div><div className="search-dialog-footer">{eligible ? <Link to={resultsPath}>See catalog results</Link> : <span>Search by name, house, or edition.</span>}</div>
  </div></dialog>;
}

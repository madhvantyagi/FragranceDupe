import { useEffect, useMemo, useRef, useState } from 'react';
import { brandById, forOriginal, money, originalById, originals, products } from './catalog';
import { getBenchTotals, type BenchTotals } from './benchmark';
import { selectedBottle } from './catalog';
import { BottleSize } from './BottleSize';
import { averageScore, CRITERIA, pricePerMl, searchMatches } from './domain';
import { useBench } from './context';
import { Bottle, EmptyState, Link, SaveButton, SourceNote } from './components';
import { PricePlot, priceAxis } from './Charts';
import { Icon } from './Icon';
import { OriginalBrowseCard } from './OriginalBrowseCard';
import { canSearch, catalogSearchPath, readCatalogTotals, useCatalog } from './catalog-api';
import type { CatalogIndex } from './catalog-api';
import type { Criterion } from './types';

const order = ['aventus', 'baccarat-rouge-540', 'lost-cherry', 'black-opium', 'imagination', 'delina', 'libre', 'santal-33', 'tobacco-vanille'];
const featuredPages = [['aventus', 'baccarat-rouge-540', 'lost-cherry'], ['black-opium', 'delina', 'libre']];

export function DiscoveryHomePage() {
  const { state } = useBench();
  const [query, setQuery] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const searchWrap = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [gender, setGender] = useState('All');
  const [featuredPage, setFeaturedPage] = useState(0);
  const trimmed = query.trim();
  const showSuggestions = suggestionsOpen && Boolean(trimmed);
  const eligible = showSuggestions && canSearch(trimmed);
  const { result } = useCatalog<CatalogIndex>(eligible ? catalogSearchPath(trimmed) : null, 180);
  const suggestions = result?.status === 'disabled'
    ? originals.filter(o => searchMatches(`${o.name} ${o.house} ${o.notes.join(' ')}`, trimmed)).slice(0, 4)
    : result?.data?.originals.slice(0, 4) ?? [];
  const collection = gender === 'All' ? order.map(id => originalById[id]) : originals.filter(o => o.gender === gender);

  useEffect(() => {
    if (!showSuggestions) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !searchWrap.current?.contains(event.target)) setSuggestionsOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePress);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePress);
  }, [showSuggestions]);

  return <div className="discovery-home home-studio">
    <section className="discovery-hero">
      <div className="discovery-intro">
        <h1>Find your <br />favorite <br />fragrance.</h1>
        <p className="discovery-lead">Compare fragrance dupes <span>across brands.</span></p>
        <div className="discovery-search-wrap" ref={searchWrap} data-suggestions-open={showSuggestions || undefined}
          onBlur={e => {
            if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setSuggestionsOpen(false);
          }}
          onKeyDown={e => {
            if (!showSuggestions) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              searchInput.current?.focus();
              setSuggestionsOpen(false);
              return;
            }
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            const links = [...e.currentTarget.querySelectorAll<HTMLAnchorElement>('.discovery-suggestions a')];
            const current = links.findIndex(link => link === e.target);
            if (current === -1 && (e.target !== searchInput.current || e.key !== 'ArrowDown')) return;
            const next = links[current + (e.key === 'ArrowDown' ? 1 : -1)] ?? (current === 0 && e.key === 'ArrowUp' ? searchInput.current : null);
            if (!next) return;
            e.preventDefault();
            next.focus();
          }}>
          <label className="discovery-search-label" htmlFor="discovery-search">Which original fragrance?</label>
          <form className="discovery-search" role="search" aria-label="Find fragrance dupes" onSubmit={e => {
            e.preventDefault();
            window.location.hash = `/fragrances${trimmed ? `?q=${encodeURIComponent(trimmed)}` : ''}`;
          }}>
            <Icon name="magnifer-linear" size={22} />
            <input id="discovery-search" ref={searchInput} autoComplete="off" enterKeyHint="search" maxLength={160}
              placeholder="e.g. Creed Aventus" value={query}
              aria-controls={showSuggestions ? 'discovery-suggestions' : undefined}
              onFocus={() => setSuggestionsOpen(true)} onClick={() => setSuggestionsOpen(true)}
              onChange={e => { setQuery(e.target.value); setSuggestionsOpen(true); }} />
            <button type="submit">Find dupes<Icon name="arrow-right-linear" size={18} /></button>
          </form>
          {showSuggestions && <div id="discovery-suggestions" className="discovery-suggestions" role="group" aria-label="Fragrance suggestions">{suggestions.length ? suggestions.map(o =>
            <Link to={result?.status === 'disabled' ? `/fragrance/${o.id}` : `/catalog/${o.id}?q=${encodeURIComponent(trimmed)}`} key={o.id}><span><strong>{o.name}</strong><small>{o.house} · {o.concentration || 'Edition unspecified'}</small></span><Icon name="arrow-right-linear" size={16} /></Link>
          ) : <p role="status">{!eligible ? 'Type at least two letters to search.' : !result ? 'Searching the catalog…' : result.status === 'error' || result.status === 'limited' ? 'Search is temporarily unavailable.' : 'No matches. Try a perfume name, house, or edition.'}</p>}</div>}
        </div>
        <div className="discovery-quick"><span>Try an original</span><Link to="/fragrance/aventus">Aventus</Link><Link to="/fragrance/baccarat-rouge-540">Baccarat Rouge 540</Link><Link to="/fragrance/lost-cherry">Lost Cherry</Link></div>
      </div>

      <section className="featured-gallery" aria-labelledby="featured-heading">
        <h2 id="featured-heading">Featured original fragrances</h2>
        <div className="featured-bottles" id="featured-bottles">
          {featuredPages[featuredPage].map(id => {
            const original = originalById[id];
            const image = `/images/gallery/studio/${id}`;
            const srcSet = [240, 480, 720].map(width => `${image}-${width}.webp ${width}w`).concat(`${image}.webp 1440w`).join(', ');
            return <Link className={`featured-bottle featured-${id}`} to={`/fragrance/${id}`} key={id}>
              <div className="featured-art">
                <Bottle src={`${image}.webp`} srcSet={srcSet} sizes="(max-width: 760px) min(27vw, 155px), clamp(120px, 16vw, 360px)"
                  name={`${original.house} ${original.name}`} priority />
              </div>
              <span className="featured-house">{original.house}</span>
              <strong>{original.name}</strong>
              <span className="featured-action">View dupes<Icon name="arrow-right-linear" size={15} /></span>
            </Link>;
          })}
        </div>
        <div className="featured-footer">
          <Link to="/fragrances">Browse all originals<Icon name="arrow-right-linear" size={16} /></Link>
          <div className="featured-controls">
            <span className="sr-only" role="status">Gallery page {featuredPage + 1} of {featuredPages.length}</span>
            <button type="button" aria-label="Previous featured originals" aria-controls="featured-bottles" disabled={featuredPage === 0} onClick={() => setFeaturedPage(featuredPage - 1)}><Icon name="arrow-right-linear" className="arrow-back" size={18} /></button>
            <button type="button" aria-label="Next featured originals" aria-controls="featured-bottles" disabled={featuredPage === featuredPages.length - 1} onClick={() => setFeaturedPage(featuredPage + 1)}><Icon name="arrow-right-linear" size={18} /></button>
          </div>
        </div>
      </section>
    </section>

    <section className="home-price-study">
      <div><h2>Price per mL</h2><Link to="/benches" className="text-link">Rank Aventus dupes<Icon name="arrow-right-linear" size={17} /></Link></div>
      <PricePlot items={forOriginal('aventus').slice(0, 2).map(p => selectedBottle(p, state.bottleSizes))} title="Aventus alternatives · USD per mL" compact />
    </section>

    <section className="home-index container">
      <div className="index-heading">
        <h2>Browse originals</h2>
        <div className="index-genders" role="group" aria-label="Browse fragrance collection">
          {['All', 'Men', 'Women', 'Unisex'].map(g => <button className={gender === g ? 'active' : ''} key={g} onClick={() => setGender(g)} aria-pressed={gender === g}>{g}</button>)}
        </div>
      </div>
      <div className="index-rows">
        {collection.map(o => <OriginalBrowseCard key={o.id} original={o} to={`/fragrance/${o.id}`} description={o.family} />)}
      </div>
      <div className="index-bottom"><Link to="/fragrances" className="text-link">View the full index<Icon name="arrow-right-up-linear" size={18} /></Link></div>
    </section>
  </div>;
}

export function CatalogTotals() {
  const [totals, setTotals] = useState<{ originals: number; dupes: number }>();
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    readCatalogTotals(controller.signal).then(data => {
      if (!controller.signal.aborted) setTotals(data);
    }, () => {
      if (!controller.signal.aborted) setUnavailable(true);
    });
    return () => controller.abort();
  }, []);

  return <section className="home-catalog-totals container" aria-label="Catalog totals" aria-live="polite">
    {totals ? <>
      <dl>
        <div><dt>Original fragrances</dt><dd>{totals.originals.toLocaleString('en-US')}</dd></div>
        <div><dt>Dupes</dt><dd>{totals.dupes.toLocaleString('en-US')}</dd></div>
      </dl>
      <p className="home-catalog-growth">And growing every day.</p>
    </> : <p>{unavailable ? 'Catalog totals are temporarily unavailable.' : 'Loading catalog totals…'}</p>}
  </section>;
}

type Metric = 'price' | 'community' | 'overall' | Criterion;

export function DataBenchesPage() {
  const { state, compare } = useBench();
  const [metric, setMetric] = useState<Metric>('price');
  const [originalId, setOriginalId] = useState('aventus');
  const [totals, setTotals] = useState<BenchTotals | null>(null);
  const [benchmarkError, setBenchmarkError] = useState(false);
  useEffect(() => {
    if (metric !== 'community') return;
    const controller = new AbortController();
    const refresh = () => {
      setBenchmarkError(false);
      getBenchTotals(controller.signal).then(setTotals).catch(() => {
        if (!controller.signal.aborted) setBenchmarkError(true);
      });
    };
    refresh();
    window.addEventListener('dupebench-change', refresh);
    return () => { controller.abort(); window.removeEventListener('dupebench-change', refresh); };
  }, [metric]);
  const isPrice = metric === 'price';
  const label = isPrice ? 'Price per mL' : metric === 'community' ? 'DupeBench score'
    : CRITERIA.find(c => c.key === metric)?.label ?? 'Your overall score';
  const ranked = useMemo(() => products.flatMap(base => {
    const product = selectedBottle(base, state.bottleSizes);
    if (originalId !== 'all' && product.originalId !== originalId) return [];
    if (metric === 'price' && product.available === false) return [];
    const scores = state.reviews[product.id]?.scores;
    const value = metric === 'price' ? pricePerMl(product) : metric === 'community' ? totals?.[product.id]?.overall
      : metric === 'overall' ? averageScore(scores)?.score : scores?.[metric];
    return value == null ? [] : [{ product, value }];
  }).sort((a, b) => isPrice ? a.value - b.value : b.value - a.value), [metric, originalId, state.reviews, state.bottleSizes, totals, isPrice]);
  const axis = isPrice ? priceAxis(ranked.map(entry => entry.value)) : { max: 5, ticks: [1, 2, 3, 4, 5] };
  const currency = isPrice ? '/ mL' : '/ 5';
  const pending = metric === 'community' && !totals;
  return <div className="data-bench-page">
    <header className="bench-title-band"><div className="container"><h1>Dupe rankings</h1>
    </div></header>
    <div className="container">
      <div className="rank-controls">
        <label>Original fragrance<select value={originalId} onChange={e => setOriginalId(e.target.value)}>
          <option value="all">All originals</option>{originals.map(o => <option key={o.id} value={o.id}>{o.name} · {o.house}</option>)}
        </select></label>
        <label>Rank by<select id="ranking-metric" value={metric} onChange={e => setMetric(e.target.value as Metric)}>
          <option value="price">Price per mL</option><option value="community">DupeBench score</option>
          <optgroup label="Your ratings"><option value="overall">Your overall score</option>
            {CRITERIA.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</optgroup>
        </select></label>
        {!pending && (metric !== 'community' || !benchmarkError) && <div className="bench-scope" aria-live="polite">
          <strong>{ranked.length} {isPrice ? (ranked.length === 1 ? 'spray' : 'sprays') : (ranked.length === 1 ? 'reviewed dupe' : 'reviewed dupes')}</strong>
          <span>{isPrice ? 'Lowest price per mL first' : 'Highest score first'}</span>
        </div>}
      </div>
      {metric === 'community' && benchmarkError ? <p className="rank-status" role="status">DupeBench is unavailable. Try again later.</p>
      : pending ? <p className="rank-status" role="status">Loading DupeBench scores…</p>
      : ranked.length ? <section className="ranking-desk" aria-label={`${label} comparison`}>
        <div className="ranking-columns"><span>Fragrance</span><span>Bottle price</span><span>{label}</span><span>Your shortlist</span></div>
        <div className="data-ranked-list">{ranked.map(({ product: p, value }) => {
          const selected = state.compare.includes(p.id);
          const coverage = metric === 'overall' ? averageScore(state.reviews[p.id]?.scores)?.count : null;
          const count = metric === 'community' ? totals?.[p.id]?.count : null;
          return <article className="data-ranked-row" data-brand={p.brandId} key={p.id}>
            <div className="data-ranked-identity"><Link to={`/product/${p.id}`}><Bottle src={p.image} name={p.name} sizes="65px" /></Link>
              <div><Link to={`/brand/${p.brandId}`} className="rank-brand">{brandById[p.brandId].name}</Link>
                <Link to={`/product/${p.id}`}><h2>{p.name}</h2></Link>
                {originalId === 'all' && <Link to={`/fragrance/${p.originalId}`} className="rank-original">{originalById[p.originalId].name}</Link>}
              </div>
            </div>
            <div className="data-ranked-offer">
              <span className="ranking-card-caption">Bottle price</span>
              <strong>{money(p.price)}</strong><BottleSize product={p} />
            </div>
            <div className="ranking-plot-cell">
              <span className="ranking-card-caption">{label}</span>
              <div className="ranking-exact"><strong>{isPrice ? money(value, 2) : value.toFixed(1)}<small>{currency}</small></strong>
                {coverage && <span>{coverage}/6 criteria</span>}{count && <span>{count} {count === 1 ? 'review' : 'reviews'}</span>}</div>
              <span className={isPrice ? 'unit-price-meter' : 'ranking-plot-lane ordinal-lane'} aria-hidden="true">
                {isPrice ? <b style={{ width: `${100 * value / axis.max}%` }} /> : <>
                  {axis.ticks.map(t => <i key={t} style={{ left: `${(t - 1) * 25}%` }} />)}
                  <b className="ranking-score-dot" style={{ left: `${(value - 1) * 25}%` }} /></>}
              </span>
            </div>
            <div className="ranking-actions"><SaveButton id={p.id} /><button type="button" onClick={() => compare(p.id)}
              aria-label={`${selected ? 'Remove' : 'Compare'} ${p.name}`} aria-pressed={selected} className={`rank-compare ${selected ? 'selected' : ''}`}>
              <Icon name={selected ? 'check-circle-linear' : 'add-circle-linear'} size={16} /><span>{selected ? 'Added' : 'Compare'}</span></button></div>
          </article>;
        })}</div>
        {isPrice && <p className="ranking-axis-caption">Bar scale · $0–{money(axis.max, 2)} per mL</p>}
      </section> : isPrice ? <EmptyState title="No priced sprays for this original"
        text="Choose another fragrance to compare price per mL." action="Show all originals" onAction={() => setOriginalId('all')} />
      : <EmptyState title={metric === 'community' ? 'No DupeBench reviews yet' : 'No personal ratings here yet'}
        text={metric === 'community' ? 'Rate a dupe you’ve worn and include your scores in DupeBench.' : 'Rate a dupe you’ve worn to see it here.'} action="Find a fragrance to rate" />}
      {isPrice && ranked.length > 0 && <SourceNote>Prices checked Nov 17–18, 2026. Prices are in USD before tax and shipping.</SourceNote>}
    </div>
  </div>;
}

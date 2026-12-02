import { useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { brands, brandById, checkedDate, forOriginal, money, originalById, originals, productById, products } from './catalog';
import { selectedBottle } from './catalog';
import { BottleSize } from './BottleSize';
import { averageScore, CRITERIA, pricePerMl, searchMatches } from './domain';
import { useBench } from './context';
import { CollectionAction } from './CollectionAction';
import { collectionDupe } from './collection-fragrances';
import { Bottle, EmptyState, Link, OriginalCard, ProductCard, ProductRows, SaveButton, SectionHead, SourceNote, Stars } from './components';
import { Icon } from './Icon';
import { browseOffset, VerifiedCatalog } from './VerifiedCatalog';
import type { Product } from './types';
import { usePublishedListings } from './published-listings';

const genders = ['All scents', 'Men', 'Women', 'Unisex'];
const HOME_ORDER = ['baccarat-rouge-540', 'aventus', 'lost-cherry', 'imagination', 'black-opium', 'delina', 'santal-33', 'libre'];

function Tabs({ values, value, onChange, label }: { values: string[]; value: string; onChange: (v: string) => void; label: string }) {
  return <div className="tabs" role="group" aria-label={label}>{values.map(v => <button key={v} onClick={() => onChange(v)} className={v === value ? 'active' : ''} aria-pressed={v === value}>{v}</button>)}</div>;
}
function Breadcrumb({ children }: { children: ReactNode }) { return <div className="breadcrumb"><Link to="/">Home</Link><Icon name="alt-arrow-right-linear" size={13} />{children}</div>; }
function DisplaySwitch({ view, setView }: { view: string; setView: (v: string) => void }) { return <div className="display-switch" role="group" aria-label="View style"><button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')} aria-label="List view" aria-pressed={view === 'list'}><Icon name="list-linear" size={19} /></button><button className={view === 'grid' ? 'active' : ''} onClick={() => setView('grid')} aria-label="Grid view" aria-pressed={view === 'grid'}><Icon name="widget-2-linear" size={18} /></button></div>; }
function ProductCollection({ items, heading = 'Dupes', brandFilter = true }: { items: Product[]; heading?: ReactNode; brandFilter?: boolean }) {
  const { state } = useBench();
  const [brand, setBrand] = useState('all');
  const [format, setFormat] = useState('all');
  const [sort, setSort] = useState('curated');
  const [view, setView] = useState('list');
  const [query, setQuery] = useState('');
  const presentBrands = brands.filter(b => items.some(p => p.brandId === b.id));
  let shown = items.map(p => selectedBottle(p, state.bottleSizes)).filter(p => (brand === 'all' || p.brandId === brand) && (format === 'all' || p.format === format) && searchMatches(`${p.name} ${brandById[p.brandId].name} ${p.notes.join(' ')} ${originalById[p.originalId].name}`, query));
  shown = [...shown].sort((a, b) => {
    if (sort === 'price') return (a.price ?? Infinity) - (b.price ?? Infinity);
    if (sort === 'ml') return (pricePerMl(a) ?? Infinity) - (pricePerMl(b) ?? Infinity);
    if (sort === 'retailer') return (b.vendorRating ?? -1) - (a.vendorRating ?? -1);
    if (sort === 'personal') return (averageScore(state.reviews[b.id]?.scores)?.score ?? -1) - (averageScore(state.reviews[a.id]?.scores)?.score ?? -1);
    return 0;
  });
  return <section className="collection-section" id="alternatives"><SectionHead title={heading} />
    <div className="collection-toolbar"><div className="collection-filters"><label className="filter-search"><Icon name="magnifer-linear" size={17} /><input aria-label="Search alternatives" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search alternatives" /></label>{brandFilter && <label className="select-wrap"><span className="sr-only">Filter by brand</span><select value={brand} onChange={e => setBrand(e.target.value)}><option value="all">All brands</option>{presentBrands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select><Icon name="alt-arrow-down-linear" size={12} /></label>}<label className="select-wrap"><span className="sr-only">Fragrance format</span><select value={format} onChange={e => setFormat(e.target.value)}><option value="all">All formats</option><option value="spray">Sprays</option><option value="oil">Perfume oils</option></select><Icon name="alt-arrow-down-linear" size={12} /></label></div><div className="collection-display"><label className="select-wrap sort-select"><Icon name="sort-linear" size={16} /><span className="sr-only">Sort alternatives</span><select value={sort} onChange={e => setSort(e.target.value)}><option value="curated">Catalog order</option><option value="price">Lowest bottle price</option><option value="ml">Lowest price / mL</option><option value="retailer">Retailer rating</option><option value="personal">Your highest rated</option></select></label><DisplaySwitch view={view} setView={setView} /></div></div>
    <p className="results-count" aria-live="polite">{shown.length} {shown.length === 1 ? 'alternative' : 'alternatives'}{sort === 'personal' ? ' · unrated fragrances appear last' : sort === 'ml' ? ' · verified spray sizes first; oils are a separate format' : ''}</p>
    {shown.length ? view === 'list' ? <ProductRows items={shown} /> : <div className="product-grid">{shown.map(p => <ProductCard product={p} key={p.id} showOriginal />)}</div> : <EmptyState title="No matching dupes" text="Clear the search or select another format." action="Clear filters" onAction={() => { setQuery(''); setBrand('all'); setFormat('all'); }} />}
    <SourceNote />
  </section>;
}

export function HomePage() {
  const [gender, setGender] = useState('All scents');
  const [query, setQuery] = useState('');
  const featured = gender === 'All scents' ? HOME_ORDER.map(id => originalById[id]) : originals.filter(o => o.gender === gender);
  const searchResults = query.trim() ? originals.filter(o => searchMatches(`${o.house} ${o.name} ${o.notes.join(' ')}`, query)).slice(0, 4) : [];
  return <>
    <section className="home-hero"><div className="hero-photograph" role="img" aria-label="Conceptual still life of unbranded perfume bottles in amber light and fine smoke" /><div className="hero-shade" />
      <div className="hero-inner"><p className="eyebrow hero-eyebrow" data-hero-reveal><span />THE FRAGRANCE ALTERNATIVE INDEX</p><h1 data-hero-reveal>Same feeling.<br />A <em>different</em> price.</h1><p className="hero-description" data-hero-reveal>Find the scents you love, beyond the label.<br />Discover alternatives. Compare the details.<br className="mobile-break" /> Make up your own mind.</p>
        <div className="hero-search-wrap" data-hero-reveal><form className="hero-search" onSubmit={e => { e.preventDefault(); window.location.hash = `/fragrances${query ? `?q=${encodeURIComponent(query)}` : ''}`; }}><Icon name="magnifer-linear" size={21} /><label htmlFor="hero-search" className="sr-only">Find an original fragrance</label><input id="hero-search" placeholder="Which fragrance do you love?" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} /><button type="submit" aria-label="Find fragrances"><Icon name="arrow-right-linear" size={21} /></button></form>
          {query && <div className="hero-search-results">{searchResults.length ? searchResults.map(o => <Link key={o.id} to={`/fragrance/${o.id}`}><span>{o.house}<strong>{o.name}</strong></span><Icon name="arrow-right-up-linear" size={18} /></Link>) : <p>No matching original. Try a fragrance name or note.</p>}</div>}
        </div><div className="hero-quick-links" data-hero-reveal><span>A good place to start</span><Link to="/fragrance/aventus">Aventus</Link><Link to="/fragrance/baccarat-rouge-540">Baccarat Rouge 540</Link><Link to="/fragrance/black-opium">Black Opium</Link></div>
      </div><div className="hero-bottom"><div className="hero-counts"><span><strong>{originals.length}</strong>original scents</span><i /><span><strong>{products.length}</strong>real alternatives</span><i /><span><strong>{brands.length}</strong>fragrance houses</span></div><span className="hero-photo-caption">A STUDY IN SCENT · CONCEPTUAL STILL LIFE</span><Link to="/fragrances" className="hero-scroll">Explore the collection<Icon name="arrow-right-linear" size={17} /></Link></div>
    </section>
    <div className="trust-strip"><span><span className="tiny-diamond" />Real products, researched by hand</span><span><span className="tiny-diamond" />Retailer ratings, clearly sourced</span><span><span className="tiny-diamond" />Your nose has the final say</span></div>
    <section className="section container home-collection"><SectionHead label="FOLLOW A FAMILIAR SCENT" title={<>An original.<br className="desktop-break" /> <em>A world of alternatives.</em></>}><p>Start with a fragrance you know.<br />See what else is out there.</p><Link to="/fragrances" className="text-link">View all {originals.length} originals<Icon name="arrow-right-up-linear" size={17} /></Link></SectionHead>
      <div className="collection-tabs"><Tabs values={genders} value={gender} onChange={setGender} label="Browse fragrance collection" /><span className="eyebrow muted">THE STARTING COLLECTION</span></div>
      <div className="original-grid">{featured.map(o => <OriginalCard key={o.id} original={o} />)}</div>
    </section>
    <section className="method-editorial container" data-reveal><div className="method-editorial-left"><p className="eyebrow copper">A LITTLE LESS GUESSWORK</p><h2>Your nose.<br /><em>Your rules.</em></h2><p>A dupe can echo an original and still have a character of its own. We make room for both.</p><Link to="/method" className="text-link">A more considered comparison<Icon name="arrow-right-up-linear" size={18} /></Link><span className="editorial-footnote">SIX CRITERIA. YOUR POINT OF VIEW.</span></div><div className="method-editorial-right">{[{ n: '01', title: 'Find your reference.', text: 'Begin with an original you love. Discover its declared inspirations and reported alternatives.' }, { n: '02', title: 'Put the details side by side.', text: 'Bottle sizes, price per mL, scent notes, and retailer reviews. A clearer picture, in one place.' }, { n: '03', title: 'Make it personal.', text: 'Rate what you’ve worn. Keep a shelf of favorites. Build a bench around your own taste.' }].map(step => <div className="method-step" key={step.n}><span>{step.n}</span><div><h3>{step.title}</h3><p>{step.text}</p></div><Icon name="arrow-right-up-linear" size={22} /></div>)}</div></section>
    <section className="section container home-brands"><SectionHead label="MANY INTERPRETATIONS. DIFFERENT SIGNATURES." title={<>Meet the <em>makers.</em></>}><Link to="/brands" className="text-link">Explore all {brands.length} brands<Icon name="arrow-right-up-linear" size={17} /></Link></SectionHead><div className="brand-word-grid">{brands.slice(0, 6).map(b => <Link to={`/brand/${b.id}`} key={b.id}><span>{b.name}</span><Icon name="arrow-right-up-linear" size={16} /></Link>)}</div></section>
  </>;
}

export function ExplorePage() {
  const { hash, search } = window.location;
  const params = new URLSearchParams(hash.startsWith('#/') ? hash.split('?')[1] : search);
  const initialQuery = params.get('q') ?? '';
  return <VerifiedCatalog initialQuery={initialQuery} initialOffset={browseOffset(params.get('offset'))}
    fallback={<LocalExplorePage initialQuery={initialQuery} />} />;
}

function LocalExplorePage({ initialQuery }: { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [gender, setGender] = useState('All scents');
  const [family, setFamily] = useState('all');
  const shown = originals.filter(o => (gender === 'All scents' || o.gender === gender) && (family === 'all' || o.family === family) && searchMatches(`${o.name} ${o.house} ${o.family} ${o.notes.join(' ')}`, query));
  return <div className="container explore-page"><header className="page-heading explore-heading"><h1>Find fragrance dupes</h1></header>
    <div className="explore-controls"><label className="explore-search"><Icon name="magnifer-linear" size={21} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search an original, a house, a note…" aria-label="Search original fragrances" />{query && <button onClick={() => setQuery('')} aria-label="Clear search"><Icon name="close-circle-linear" size={20} /></button>}</label><label className="select-wrap"><span className="sr-only">Filter scent family</span><select value={family} onChange={e => setFamily(e.target.value)}><option value="all">All scent families</option>{[...new Set(originals.map(o => o.family))].sort().map(f => <option key={f}>{f}</option>)}</select><Icon name="alt-arrow-down-linear" size={14} /></label></div><div className="collection-tabs"><Tabs values={genders} value={gender} onChange={setGender} label="Fragrance browsing lanes" /><span className="eyebrow muted" aria-live="polite">{shown.length} originals</span></div>
    {shown.length ? <div className="original-grid explore-grid">{shown.map(o => <OriginalCard original={o} key={o.id} />)}</div> : <EmptyState title="No fragrances match." text="Try a different name or clear your filters." action="Clear filters" onAction={() => { setQuery(''); setGender('All scents'); setFamily('all'); }} />}
    <SourceNote>Gender categories follow the brands’ descriptions. You can browse any category.</SourceNote>
  </div>;
}

export function OriginalPage({ id }: { id: string }) {
  const original = originalById[id];
  if (!original) return <NotFoundPage />;
  const items = forOriginal(id);
  const prices = items.filter(p => p.price != null).map(p => p.price!);
  return <div className="container"><Breadcrumb><Link to="/fragrances">Fragrances</Link><Icon name="alt-arrow-right-linear" size={13} /><span>{original.name}</span></Breadcrumb>
    <section className="original-hero" style={{ '--bottle-accent': original.accent } as CSSProperties}><div className="original-hero-art" data-hero-reveal><div className="reference-label"><span>THE ORIGINAL REFERENCE</span><span>NO. {String(originals.indexOf(original) + 1).padStart(2, '0')}</span></div><Bottle src={original.image} name={`${original.house} ${original.name}`} priority /><span className="original-art-signature">The scent that started the search.</span></div>
      <div className="original-hero-copy"><p className="eyebrow copper" data-hero-reveal>{original.house}</p><h1 data-hero-reveal>{original.name}</h1><p className="original-concentration">{original.concentration}<span>·</span>{original.gender}</p><p className="detail-description">{original.description}</p><div className="notes-pills">{original.notes.slice(0, 5).map(n => <span key={n}>{n}</span>)}</div><div className="original-stats"><div><strong>{items.length}</strong><span>alternatives to explore</span></div><div><strong>{prices.length ? money(Math.min(...prices)) : '—'}</strong><span>lowest listed bottle price</span></div><div><strong>{new Set(items.map(p => p.brandId)).size}</strong><span>different interpretations</span></div></div><a href="#alternatives" className="button primary" onClick={e => { e.preventDefault(); document.getElementById('alternatives')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }}>Explore the alternatives<Icon name="arrow-right-linear" size={18} /></a><a className="original-source text-link muted" href={original.sourceUrl} target="_blank" rel="noreferrer">Meet the original at {original.house}<Icon name="arrow-right-up-linear" size={14} /></a></div>
    </section><div className="reference-note"><Icon name="info-circle-linear" size={17} /><p>These alternatives reference the {original.name} fragrance family. A brand’s inspiration claim doesn’t establish an exact match. Target concentration is unspecified unless its source names a version.</p></div><ProductCollection items={items} />
    <div className="continue-discovery"><span className="eyebrow muted">KEEP FOLLOWING YOUR NOSE</span><Link to="/fragrances">Back to the fragrance index<Icon name="arrow-right-up-linear" size={22} /></Link></div>
  </div>;
}

export function ProductPage({ id }: { id: string }) {
  const { state, rate, compare } = useBench();
  const base = productById[id];
  if (!base) return <NotFoundPage />;
  const p = selectedBottle(base, state.bottleSizes);
  const brand = brandById[p.brandId]; const original = originalById[p.originalId];
  const review = state.reviews[id]; const score = averageScore(review?.scores);
  const related = forOriginal(p.originalId).filter(x => x.id !== id).slice(0, 4).map(item => selectedBottle(item, state.bottleSizes));
  return <div className="container"><Breadcrumb><Link to={`/fragrance/${p.originalId}`}>{original.name} dupes</Link><Icon name="alt-arrow-right-linear" size={13} /><span>{p.name}</span></Breadcrumb>
    <section className="product-detail-hero"><div className="product-detail-art" data-hero-reveal><SaveButton id={p.id} /><Bottle src={p.image} name={`${brand.name} ${p.name}`} sizes="(max-width: 760px) 84vw, 40vw" priority /><span className="product-art-caption">{brand.name} · {p.format === 'oil' ? 'Perfume oil' : 'Fragrance spray'}</span></div><div className="product-detail-copy"><Link to={`/brand/${brand.id}`} className="eyebrow copper" data-hero-reveal>{brand.name}<Icon name="arrow-right-up-linear" size={13} /></Link><h1 data-hero-reveal>{p.name}</h1><Link className="product-reference" to={`/fragrance/${original.id}`}>{p.mappingType === 'brand' ? 'Inspired by' : 'Reported alternative to'} <strong>{original.house} {original.name}</strong><Icon name="arrow-right-linear" size={16} /></Link><div className="product-retailer-rating"><Stars rating={p.vendorRating} count={p.vendorReviewCount} /><span>reviews on {brand.name}</span></div><p className="detail-description">{p.description}</p><div className="product-specs"><div><span>BOTTLE SIZE</span><BottleSize product={p} /></div><div><span>CONCENTRATION</span><strong>{p.concentration || 'Not specified'}</strong></div><div><span>FORMAT</span><strong>{p.format === 'oil' ? 'Perfume oil' : 'Spray'}</strong></div></div><div className="product-price"><strong>{money(p.price, p.price && p.price % 1 ? 2 : 0)}</strong><span>{pricePerMl(p) != null ? `${money(pricePerMl(p), 2)} per mL` : p.format === 'oil' ? 'Oil format · compare separately from sprays' : 'Verify the latest price with the brand'}{p.available === false && <small>Currently unavailable at source</small>}</span></div><div className="detail-actions"><CollectionAction fragrance={collectionDupe(p)} /><button className="button primary" onClick={() => rate(p)}>{review ? 'Edit review' : 'Write a review'}<Icon name="pen-linear" size={17} /></button><a className="button outline" href={p.sourceUrl} target="_blank" rel="noreferrer">Visit {brand.name}<Icon name="arrow-right-up-linear" size={17} /></a></div><button className="text-link product-add-compare" aria-pressed={state.compare.includes(id)} onClick={() => compare(p.id)}><Icon name={state.compare.includes(id) ? 'check-circle-linear' : 'add-circle-linear'} size={18} />{state.compare.includes(id) ? 'Added to compare' : 'Add to compare'}</button>{p.priceNote && <p className="price-caveat">{p.priceNote}</p>}</div></section>
    <section className="product-evaluation"><div className="evaluation-heading"><h2>Your ratings</h2><div className="overall-score"><strong>{score ? score.score.toFixed(1) : '—'}<small>/5</small></strong><span>{score ? `Your overall · ${score.count} of 6 criteria` : 'Not rated'}</span></div><button className="button outline" onClick={() => rate(p)}>{review ? 'Edit review' : 'Write a review'}<Icon name="arrow-right-linear" size={16} /></button></div><div className="evaluation-criteria">{CRITERIA.map(c => <div className="criterion-display" key={c.key}><Icon name={c.icon} size={18} /><div><strong>{c.label}</strong><p>{c.hint}</p></div><div className="criterion-meter"><span style={{ width: review?.scores[c.key] ? `${review.scores[c.key]! * 20}%` : 0 }} /></div><span>{review?.scores[c.key]?.toFixed(1) || '—'}</span></div>)}<p className="local-footnote">Your personal ratings are private to your account. Similarity is optional if you haven’t tried the original.</p></div></section>
    {review && <div className="written-review"><span className="eyebrow copper">YOUR WEAR NOTES</span>{review.text && <blockquote>“{review.text}”</blockquote>}<span>{review.wornHours && `${review.wornHours} noticed · `}Saved {new Date(review.updatedAt).toLocaleDateString('en-US')}</span></div>}
    <div className="product-source-panel"><div><p className="eyebrow muted">A CLEARER PAPER TRAIL</p><h3>The source of the scent.</h3></div><div><p>{p.mappingType === 'brand' ? 'This brand explicitly names its inspiration. That is a brand claim, rather than an independently measured similarity score.' : 'This comparison comes from external reporting or community discussion. The brand does not declare this inspiration.'}</p><div className="source-links"><a href={p.mappingSourceUrl} target="_blank" rel="noreferrer">{p.mappingType === 'brand' ? 'Brand inspiration source' : 'Read the comparison source'}<Icon name="arrow-right-up-linear" size={15} /></a><a href={p.sourceUrl} target="_blank" rel="noreferrer">Product, price & retailer reviews<Icon name="arrow-right-up-linear" size={15} /></a></div><small>Offer checked {checkedDate(p.offerCheckedAt ?? p.checkedAt)} · Original target version: {p.targetVersion}</small></div></div>
    <section className="section"><SectionHead title={`More dupes for ${original.name}`}><Link to={`/fragrance/${original.id}`} className="text-link">View all dupes<Icon name="arrow-right-up-linear" size={16} /></Link></SectionHead><div className="product-grid">{related.map(item => <ProductCard product={item} key={item.id} />)}</div></section><SourceNote />
  </div>;
}

export function ComparePage() {
  const { state, compare, clearCompare, rate } = useBench();
  const items = state.compare.map(id => productById[id]).filter(Boolean);
  const original = items[0] ? originalById[items[0].originalId] : null;
  const columns = { '--comparison-columns': items.length } as CSSProperties;
  return <div className="container"><Breadcrumb><Link to="/benches">The benches</Link><Icon name="alt-arrow-right-linear" size={13} /><span>Your comparison</span></Breadcrumb><header className="page-heading compare-heading"><div><p className="eyebrow copper" data-hero-reveal>THE COMPARISON BENCH</p><h1 data-hero-reveal>A closer <em>look.</em></h1><p>One reference. Different interpretations. The details, together.</p></div>{items.length > 0 && <button className="text-link muted" onClick={clearCompare}>Clear the bench<Icon name="refresh-linear" size={16} /></button>}</header>
    {!items.length ? <EmptyState title="Make room for a comparison." text="Choose up to three alternatives from an original fragrance page. Your bench puts every detail side by side." /> : <><div className="comparison-reference"><Bottle src={original!.image} name={original!.name} /><div><span className="eyebrow muted">YOUR ORIGINAL REFERENCE</span><Link to={`/fragrance/${original!.id}`}>{original!.house} <strong>{original!.name}</strong></Link></div><Link to={`/fragrance/${original!.id}`} className="text-link">{items.length < 3 ? 'Add another alternative' : 'Explore all alternatives'}<Icon name="add-circle-linear" size={18} /></Link></div><div className="comparison-scroll" tabIndex={0} aria-label="Side-by-side comparison, scroll horizontally on small screens"><div className="comparison-table" style={columns}>
      <div className="compare-table-row compare-product-heading"><div className="compare-row-label"><span className="eyebrow muted">YOUR BENCH</span><h3>{items.length} {items.length === 1 ? 'interpretation' : 'interpretations'}.</h3><p>Source data and your own impressions, kept distinct.</p></div>{items.map(p => <div className="compare-product" key={p.id}><button className="icon-button compare-remove" onClick={() => compare(p.id)} aria-label={`Remove ${p.name}`}><Icon name="close-circle-linear" size={20} /></button><Link to={`/product/${p.id}`}><Bottle src={p.image} name={p.name} /></Link><Link to={`/brand/${p.brandId}`} className="eyebrow copper">{brandById[p.brandId].name}</Link><Link to={`/product/${p.id}`}><h3>{p.name}</h3></Link><button onClick={() => rate(p)} className="text-link">{state.reviews[p.id] ? 'Edit your rating' : 'Rate this scent'}<Icon name="pen-linear" size={13} /></button></div>)}</div>
      <CompareRow label="Listed bottle price" items={items} render={p => <><strong className="compare-price">{money(p.price, p.price && p.price % 1 ? 2 : 0)}</strong><small>{p.sizeMl ? `${p.sizeMl} mL` : 'Size unverified'}{p.available === false ? ' · unavailable' : ''}</small></>} />
      <CompareRow label="Price per mL" items={items} render={p => <><strong>{pricePerMl(p) != null ? money(pricePerMl(p), 2) : '—'}</strong>{p.format === 'oil' && <small>Oil · separate format</small>}</>} />
      <CompareRow label="Concentration / format" items={items} render={p => <><span>{p.concentration || 'Not specified'}</span><small>{p.format === 'oil' ? 'Perfume oil' : 'Spray'}</small></>} />
      <CompareRow label="Inspiration evidence" items={items} render={p => <><span>{p.mappingType === 'brand' ? 'Brand-declared' : 'Reported similarity'}</span><small>Target version: {p.targetVersion}</small></>} />
      <CompareRow label="Retailer rating" items={items} render={p => <><Stars rating={p.vendorRating} count={p.vendorReviewCount} /><small>on {brandById[p.brandId].name}</small></>} />
      <CompareRow label="Your overall score" className="personal-score-row" items={items} render={p => { const score = averageScore(state.reviews[p.id]?.scores); return score ? <><strong className="personal-score-number">{score.score.toFixed(1)}<small>/5</small></strong><small>{score.count} criteria rated</small></> : <button className="text-link" onClick={() => rate(p)}>Add your impression<Icon name="add-circle-linear" size={15} /></button>; }} />
      {CRITERIA.map(c => <CompareRow key={c.key} label={c.label} items={items} render={p => { const value = state.reviews[p.id]?.scores[c.key]; return <div className="compare-criterion"><div className="criterion-meter"><span style={{ width: value ? `${value * 20}%` : 0 }} /></div><span>{value ? `${value.toFixed(1)} / 5` : 'Not rated'}</span></div>; }} />)}
      <CompareRow label="Listed scent notes" items={items} render={p => <span className="compare-notes">{p.notes.slice(0, 6).join(' · ') || 'Not specified'}</span>} />
      <CompareRow label="Explore at the source" items={items} render={p => <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="text-link">Visit {brandById[p.brandId].name}<Icon name="arrow-right-up-linear" size={16} /></a>} />
    </div></div><SourceNote /><p className="comparison-explanation">Your overall is the equal average of rated criteria; coverage is shown beside it. Retailer ratings come from separate audiences and aren’t similarity tests. No community scores are simulated.</p></>}
  </div>;
}
function CompareRow({ label, items, render, className = '' }: { label: string; items: Product[]; render: (p: Product) => ReactNode; className?: string }) { return <div className={`compare-table-row ${className}`}><div className="compare-row-label">{label}</div>{items.map(p => <div className="compare-cell" key={p.id}>{render(p)}</div>)}</div>; }

export function BrandPage({ id }: { id: string }) {
  const brand = brandById[id];
  if (!brand) return <NotFoundPage />;
  const items = products.filter(p => p.brandId === id);
  return <div className="container"><Breadcrumb><Link to="/brands">The brands</Link><Icon name="alt-arrow-right-linear" size={13} /><span>{brand.name}</span></Breadcrumb><section className="brand-profile" style={{ '--brand-accent': brand.accent } as CSSProperties}><div className="brand-profile-copy"><h1 data-hero-reveal>{brand.name}</h1><p className="brand-profile-description">{brand.description}</p><div className="brand-profile-facts"><span><strong>{items.length}</strong>dupes</span><span><strong>{new Set(items.map(p => p.originalId)).size}</strong>originals</span></div><a href={brand.url} target="_blank" rel="noreferrer" className="text-link">Visit {brand.name}<Icon name="arrow-right-up-linear" size={17} /></a></div><div className="brand-profile-art" data-hero-reveal>{items.slice(0, 3).map((p, i) => <div key={p.id} className={`brand-profile-bottle bottle-${i}`}><Bottle src={p.image} name={p.name} /><span>{p.name}</span></div>)}</div></section><div className="brand-policy"><span className="eyebrow muted">HOW THESE ALTERNATIVES ARE LINKED</span><p>{brand.mappingPractice === 'Declared inspirations' ? 'This house names its inspirations. Individual product pages link to those declarations, with target versions preserved as stated.' : 'Original-fragrance associations come from external reporting or community comparisons. Each is labeled and linked to its evidence.'}</p></div><ProductCollection items={items} heading={`${brand.name} dupes`} brandFilter={false} /></div>;
}

export function MyBenchPage() {
  const { state, rate, compare } = useBench();
  const [tab, setTab] = useState<'saved' | 'reviews'>('saved');
  const listings = usePublishedListings(state.saved);
  const listingIds = [...state.saved].reverse().filter(id => /^listing-[1-9]\d*$/.test(id));
  const savedItems = [...state.saved].reverse().map(id => productById[id]).filter(Boolean);
  const reviewed = Object.values(state.reviews)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map(review => productById[review.productId]).filter(Boolean);
  const items = (tab === 'saved' ? savedItems : reviewed).map(p => selectedBottle(p, state.bottleSizes));

  return <div className="container personal-page">
    <header className="page-heading shelf-heading"><h1>Saved &amp; reviews</h1><p>Saved to your account.</p></header>
    <div className="collection-tabs saved-toolbar">
      <div className="tabs" role="group" aria-label="Saved and reviews">
        <button className={tab === 'saved' ? 'active' : ''} aria-pressed={tab === 'saved'} onClick={() => setTab('saved')}>Saved <span>{state.saved.length}</span></button>
        <button className={tab === 'reviews' ? 'active' : ''} aria-pressed={tab === 'reviews'} onClick={() => setTab('reviews')}>Reviews <span>{reviewed.length}</span></button>
      </div>
      <Link to="/benches" className="text-link">Rankings<Icon name="arrow-right-up-linear" size={16} /></Link>
    </div>
    {tab === 'saved' && listings.loading && <p role="status">Loading saved catalog fragrances…</p>}
    {tab === 'saved' && listings.error && <p role="alert">Saved catalog details could not be loaded. <button className="text-link" onClick={listings.retry}>Try again</button></p>}
    {items.length || (tab === 'saved' && listingIds.length) ? <div className="saved-list">{items.map(p => {
      const review = state.reviews[p.id];
      const score = averageScore(review?.scores);
      const selected = state.compare.includes(p.id);
      return <article className="saved-row" key={p.id}>
        <Link to={`/product/${p.id}`} className="saved-row-art" aria-label={`View ${p.name}`}><Bottle src={p.image} name={p.name} /></Link>
        <div className="saved-row-identity">
          <span>{brandById[p.brandId].name}</span><h2><Link to={`/product/${p.id}`}>{p.name}</Link></h2>
          <Link to={`/fragrance/${p.originalId}`}>For {originalById[p.originalId].name}</Link>
          {tab === 'reviews' && review?.text && <p className="saved-review-text">{review.text}</p>}
          {tab === 'reviews' && review?.wornHours && <p className="saved-wear-time">Wear time · {review.wornHours}</p>}
        </div>
        <div className="saved-row-price"><strong>{money(p.price)}</strong>{p.sizeMl && <span>{p.sizeMl} mL</span>}</div>
        <div className="saved-row-rating">
          {score && <span><strong>{score.score.toFixed(1)}/5</strong> · {score.count}/6 rated</span>}
          <button type="button" className="text-link" onClick={() => rate(p)}>{review ? 'Edit review' : 'Rate dupe'}<Icon name="pen-linear" size={14} /></button>
        </div>
        <div className="saved-row-actions">
          <button type="button" className={`rank-compare ${selected ? 'selected' : ''}`} aria-pressed={selected} onClick={() => compare(p.id)}><Icon name={selected ? 'check-circle-linear' : 'add-circle-linear'} size={17} />{selected ? 'Added to compare' : 'Add to compare'}</button>
          <SaveButton id={p.id} />
        </div>
      </article>;
    })}{tab === 'saved' && listingIds.map(id => {
      const listing = listings.rows[id];
      const selected = state.compare.includes(id);
      const name = listing?.dupe_name ?? (listings.loading ? 'Loading fragrance…' : 'Listing unavailable');
      return <article className="saved-row" key={id}>
        <div className="saved-row-art"><Bottle src={listing?.dupe_image_url ?? ''} name={name} /></div>
        <div className="saved-row-identity"><span>{listing?.dupe_brand}</span><h2>{listing ? <a href={listing.dupe_product_url} target="_blank" rel="noreferrer">{name}</a> : name}</h2>
          {listing && <Link to={`/catalog/${listing.original_id}`}>View original</Link>}</div>
        <div className="saved-row-price"><strong>Check price</strong></div><div />
        <div className="saved-row-actions"><button type="button" className={`rank-compare ${selected ? 'selected' : ''}`} aria-pressed={selected} onClick={() => compare(id)}>
          <Icon name={selected ? 'check-circle-linear' : 'add-circle-linear'} size={17} />{selected ? 'Added to compare' : 'Add to compare'}</button><SaveButton id={id} /></div>
      </article>;
    })}</div> : tab === 'saved'
      ? <EmptyState title="No saved dupes yet" text="Use the bookmark beside any dupe to save it here." />
      : <EmptyState title="No reviews yet" text="Rate a dupe after you’ve worn it." />}
  </div>;
}

const BENCHES = [
  { id: 'price', label: 'Lowest price / mL', title: 'More scent. Less spend.', description: 'An honest price comparison of available spray offers with verified bottle sizes. USD, before shipping and tax.' },
  { id: 'similarity', label: 'Your closest matches', title: 'The familiar feeling.', description: 'The alternatives you rated closest to their originals. Only your submitted similarity scores appear here.' },
  { id: 'longevity', label: 'Your longest lasting', title: 'Made to stay with you.', description: 'Your longevity ratings, gathered from fragrances you have actually worn.' },
  { id: 'overall', label: 'Your highest rated', title: 'The ones that stay close.', description: 'Your overall impressions, averaged equally across the criteria you rated. These are personal rankings, not community results.' },
];
export function BenchesPage() {
  const { state, rate } = useBench();
  const [bench, setBench] = useState('price');
  const [originalId, setOriginalId] = useState('all');
  const selected = BENCHES.find(b => b.id === bench)!;
  const ranked = useMemo(() => {
    const filtered = products.filter(p => originalId === 'all' || p.originalId === originalId);
    if (bench === 'price') return filtered.filter(p => p.available !== false && pricePerMl(p) != null).sort((a, b) => pricePerMl(a)! - pricePerMl(b)!);
    if (bench === 'overall') return filtered.filter(p => averageScore(state.reviews[p.id]?.scores)).sort((a, b) => averageScore(state.reviews[b.id].scores)!.score - averageScore(state.reviews[a.id].scores)!.score);
    return filtered.filter(p => state.reviews[p.id]?.scores[bench as 'similarity' | 'longevity'] != null).sort((a, b) => state.reviews[b.id].scores[bench as 'similarity' | 'longevity']! - state.reviews[a.id].scores[bench as 'similarity' | 'longevity']!);
  }, [bench, originalId, state.reviews]);
  return <div className="container benches-page"><Breadcrumb><span>The benches</span></Breadcrumb><header className="page-heading bench-page-heading"><p className="eyebrow copper" data-hero-reveal>A DIFFERENT WAY TO COMPARE</p><h1 data-hero-reveal>What matters<br /><em>to your nose?</em></h1><p>Choose a lens. Find your own kind of standout.</p></header><div className="bench-layout"><aside className="bench-sidebar"><span className="eyebrow muted">CHOOSE YOUR BENCH</span>{BENCHES.map((b, i) => <button key={b.id} className={bench === b.id ? 'active' : ''} onClick={() => setBench(b.id)} aria-pressed={bench === b.id}><span>0{i + 1}</span>{b.label}<Icon name="arrow-right-up-linear" size={17} /></button>)}<div className="bench-sidebar-note"><Icon name="info-circle-linear" size={19} /><p>Performance benches reflect your own reviews. We never fill the gaps with invented ratings.</p><Link to="/method" className="text-link">How the ratings work<Icon name="arrow-right-up-linear" size={14} /></Link></div></aside><section className="bench-ranking"><div className="ranking-head"><div><h2>{selected.title}</h2><p>{selected.description}</p></div><label className="select-wrap"><span className="sr-only">Original fragrance</span><select value={originalId} onChange={e => setOriginalId(e.target.value)}><option value="all">All originals</option>{originals.map(o => <option value={o.id} key={o.id}>{o.name}</option>)}</select><Icon name="alt-arrow-down-linear" size={13} /></label></div>
      {ranked.length ? <div className="ranked-list">{ranked.map((p, i) => { const own = bench === 'overall' ? averageScore(state.reviews[p.id]?.scores)?.score : state.reviews[p.id]?.scores[bench as 'similarity' | 'longevity']; return <article key={p.id} className="ranked-item"><span className="rank-number">{String(i + 1).padStart(2, '0')}</span><Link to={`/product/${p.id}`} className="rank-image"><Bottle src={p.image} name={p.name} /></Link><div className="ranked-copy"><span className="eyebrow muted">{brandById[p.brandId].name}</span><Link to={`/product/${p.id}`}><h3>{p.name}</h3></Link><Link to={`/fragrance/${p.originalId}`} className="rank-reference">For {originalById[p.originalId].name}</Link></div><div className="ranked-value">{bench === 'price' ? <><strong>{money(pricePerMl(p), 2)}<small>/mL</small></strong><span>{money(p.price, p.price && p.price % 1 ? 2 : 0)} · {p.sizeMl} mL spray</span></> : <><strong>{own?.toFixed(1)}<small>/5</small></strong><button onClick={() => rate(p)}>Your score · edit</button></>}</div><SaveButton id={p.id} /></article>; })}</div> : <EmptyState title="A bench that grows with you." text="Rate a fragrance you’ve worn to start seeing your personal standouts here. Your real impressions are worth waiting for." action="Find a fragrance to rate" />}
    </section></div><SourceNote />
  </div>;
}

export function MethodPage() {
  return <div className="container method-page"><Breadcrumb><span>Our method</span></Breadcrumb><header className="page-heading method-page-heading"><h1 data-hero-reveal>Ratings<br /><em>and sources.</em></h1><p>What each score measures and where prices and retailer ratings come from.</p></header><section className="method-criteria"><SectionHead title="Six rating criteria"><p>1 = Poor · 5 = Excellent</p></SectionHead>{CRITERIA.map(c => <div className="method-criterion" key={c.key}><h3>{c.label}</h3><p>{c.hint}{c.key === 'similarity' && ' Only score this if you have smelled the original. Otherwise, leave it untested.'}{c.key === 'projection' && ' A higher rating means better performance for your preferences, rather than a measured distance.'}{c.key === 'drydown' && ' Consider the character after the opening has faded.'}</p><Icon name={c.icon} size={26} /></div>)}</section><section className="rating-distinction"><div><p className="eyebrow copper">YOUR PERSONAL SCORE</p><h2>Your <em>ratings.</em></h2><p>The overall score is an equal average of your completed criteria. Five experience ratings are required; similarity is optional. Coverage always appears beside the overall.</p><p>DupeBench is our independent benchmark. If you contribute, your overall score counts once per dupe. Wear notes are private to your account. You can update or withdraw your score here.</p></div><div><p className="eyebrow muted">THE RETAILER’S SCORE</p><h2>Retailer <em>ratings.</em></h2><p>Brand-site stars and review counts are labeled by source and checked date. They measure feedback from different customers, with different expectations.</p></div></section><section className="method-data"><SectionHead label="THE CATALOG" title={<>Where the<br /><em>data comes from.</em></>} /><div className="method-data-grid"><div><h3>Inspiration links</h3><p>“Brand-declared” means the brand explicitly names its reference. “Reported similarity” links to independent reporting or a community comparison. Neither is a measured guarantee of a match.</p></div><div><h3>Fragrance versions</h3><p>Aventus, Aventus Cologne, EDT, EDP, and extrait can be different products. We preserve named versions and mark unspecified targets. Spray price-per-mL benches exclude oils.</p></div><div><h3>Prices and availability</h3><p>Prices, stock, and review counts are researched snapshots. Promotions may have conditions. Follow the source for today’s details. We exclude tax and shipping from price comparisons.</p></div><div><h3>Note photography</h3><Link to="/notes/credits" className="text-link">Sources and licenses</Link></div></div></section><div className="method-final"><Link to="/fragrances" className="button primary">Find fragrance dupes<Icon name="arrow-right-linear" size={18} /></Link></div></div>;
}
export function NotFoundPage() { return <div className="container"><EmptyState title="Page not found." text="Browse the original fragrances to find their dupes." /></div>; }

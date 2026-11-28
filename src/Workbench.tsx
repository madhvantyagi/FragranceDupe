import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { brandById, checkedDate, forOriginal, money, originalById, productById } from './catalog';
import { selectedBottle } from './catalog';
import { BottleSize } from './BottleSize';
import { averageScore, CRITERIA, pricePerMl } from './domain';
import { useBench } from './context';
import { Bottle, EmptyState, Link, SaveButton, SourceNote, Stars } from './components';
import { PricePlot, ScorePlot } from './Charts';
import { Icon } from './Icon';
import { DupeDeck, StudioDupeFilters } from './DupeDeck';
import { DupeDetail, DupeNotes, RetailerReviews } from './DupeFacts';
import { CollectionAction } from './CollectionAction';
import { collectionDupe, collectionOriginal } from './collection-fragrances';
import type { Original, Product } from './types';

const studioCard = (product: Product) => ({ ...product, brand: brandById[product.brandId].name });

export function DupeMembership({ id, name }: { id: string; name: string }) {
  const { state, compare } = useBench();
  const selected = state.compare.includes(id);
  return <>
    <button className={selected ? 'in-comparison' : ''} onClick={() => compare(id)}
      aria-label={`${selected ? 'Remove' : 'Compare'} ${name}`} aria-pressed={selected}>
      <span className="compare-square">{selected && <Icon name="check-circle-linear" size={15} />}</span>
      <span className="dupe-compare-label">{selected ? 'Added to compare' : 'Add to compare'}</span>
      <span className="dupe-compare-label-short">{selected ? 'Added' : 'Compare'}</span>
    </button>
    <SaveButton id={id} />
  </>;
}

export function AlternativeExplorer({ original, items, onReset }: { original: Original; items: Product[]; onReset?: () => void }) {
  return <DupeDeck original={original} items={items.map(studioCard)} onReset={onReset}
    membership={item => <DupeMembership id={item.id} name={item.name} />}
    renderDetails={(active, select) => <CuratedDupeDetails active={active} original={original} items={items} select={select} />} />;
}

function CuratedDupeDetails({ active, original, items, select }: {
  active: Product; original: Original; items: Product[]; select: (id: string) => void;
}) {
  const { state, rate } = useBench();
  const brand = brandById[active.brandId];
  const review = state.reviews[active.id];
  const score = averageScore(review?.scores);
  return <>
      <DupeDetail key={active.id} name={active.name} brand={brand.name}
        reference={`${active.mappingType === 'brand' ? 'Brand-declared inspiration' : 'Reported similarity'} · ${original.name}`}
        offer={<><strong>{money(active.price)}</strong><BottleSize product={active} /><span>{active.concentration || (active.format === 'oil' ? 'Perfume oil' : 'Fragrance')}</span></>}
        reviews={<RetailerReviews brand={brand.name} url={active.sourceUrl} rating={active.vendorRating} count={active.vendorReviewCount} />}>
        <p className="active-description">{active.description}</p><DupeNotes notes={active.notes} />
        <div className="active-actions"><Link to={`/product/${active.id}`} className="button chalk">Product details<Icon name="arrow-right-linear" size={17} /></Link><a href={active.sourceUrl} target="_blank" rel="noreferrer" className="button light-outline">Visit {brand.name}<Icon name="arrow-right-up-linear" size={17} /></a><CollectionAction fragrance={collectionDupe(active)} className="button light-outline" /></div><p className="active-source-meta">Offer checked {checkedDate(active.offerCheckedAt ?? active.checkedAt)} · Target version: {active.targetVersion}{active.available === false ? ' · Currently unavailable' : ''}</p>{active.priceNote && <p className="active-price-note">{active.priceNote}</p>}
      </DupeDetail>
      <div className="inspection-data"><PricePlot items={items} activeId={active.id} onSelect={select} /><section className="inspection-personal"><div className="inspection-personal-head"><div><h3>Your rating{score && <span>{score.score.toFixed(1)}<small>/5 · {score.count}/6 criteria</small></span>}</h3></div><button className="text-link" onClick={() => rate(active)}>{review ? 'Edit review' : 'Write a review'}<Icon name="pen-linear" size={15} /></button></div>
        <ScorePlot items={CRITERIA.map(c => ({ id: c.key, label: c.label, value: review?.scores[c.key] ?? null }))} />
      </section></div>
  </>;
}

export function OriginalStudioPage({ id }: { id: string }) {
  const { state } = useBench();
  const original = originalById[id];
  if (!original) return <EmptyState title="A scent outside the index." text="Find another original in the collection." />;
  const items = forOriginal(id).map(product => studioCard(selectedBottle(product, state.bottleSizes)));
  return <div className="studio-page container">
    <div className="breadcrumb"><Link to="/fragrances">Originals</Link><Icon name="alt-arrow-right-linear" size={14} /><span>{original.house}</span><Icon name="alt-arrow-right-linear" size={14} /><span>{original.name}</span></div>
    <header className="studio-heading"><div><h1>Dupes for <span>{original.name}</span></h1></div>
      <CollectionAction fragrance={collectionOriginal(original)} className="button outline studio-collection-action" />
    </header>
    <StudioDupeFilters items={items}>{(matches, reset) => <>
      <ComparisonSelection original={original} />
      <AlternativeExplorer original={original} items={matches} onReset={reset} />
    </>}</StudioDupeFilters>
    <SourceNote />
  </div>;
}

export function ComparisonSelection({ original }: { original: Pick<Original, 'id'> }) {
  const { state, compare } = useBench();
  const items = state.compare.map(id => productById[id]).filter(Boolean).map(p => selectedBottle(p, state.bottleSizes));
  if (!items.length || items[0].originalId !== original.id) return null;

  return <div className="selection-strip" aria-label="Selected dupes">
    <strong>{items.length}/3 selected</strong>
    <ul>{items.map(item => <li key={item.id}>
      <span>{item.name}</span>
      <button type="button" aria-label={`Remove ${item.name} from selection`} onClick={() => compare(item.id)}><Icon name="close-circle-linear" size={16} /></button>
    </li>)}</ul>
    <Link to="/compare" className="text-link">Compare dupes<Icon name="arrow-right-linear" size={17} /></Link>
  </div>;
}

export function ComparisonStudioPage() {
  const { state, compare, clearCompare, rate } = useBench();
  const items = state.compare.map(id => productById[id]).filter(Boolean).map(p => selectedBottle(p, state.bottleSizes));
  const original = items[0] && originalById[items[0].originalId];
  const matrix = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ previous: false, next: false });
  function syncEdges() {
    const el = matrix.current;
    if (el) setEdges({ previous: el.scrollLeft > 2, next: el.scrollWidth - el.clientWidth - el.scrollLeft > 2 });
  }
  useEffect(() => {
    const el = matrix.current;
    if (!el) return;
    syncEdges();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncEdges);
    observer?.observe(el);
    return () => observer?.disconnect();
  }, [items.length]);
  function moveMatrix(direction: number) {
    const el = matrix.current;
    if (el) el.scrollTo({ left: direction > 0 ? el.scrollWidth - el.clientWidth : 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }


  return <div className="studio-page compare-page container">
    <header className="studio-heading">
      <div><h1>Compare dupes</h1>{original && <p className="compare-reference-name">For <Link to={`/fragrance/${original.id}`}>{original.house} {original.name}</Link> <span>· {items.length}/3 selected</span></p>}</div>
      {original && <div className="compare-page-actions">
        {items.length < 3 && <Link to={`/fragrance/${original.id}`} className="button outline"><Icon name="add-circle-linear" size={17} />Add dupes</Link>}
        <button type="button" className="text-link" onClick={clearCompare}>Clear selection</button>
      </div>}
    </header>
    {original ? <>
      <div className="matrix-toolbar"><h2>Your ratings</h2><Link to="/method" className="text-link">How to rate<Icon name="arrow-right-up-linear" size={15} /></Link></div>
      {(edges.next || edges.previous) && <div className="matrix-navigation">
        <span>Compare {items.length} dupes</span><div>
          <button type="button" aria-label="Previous comparison columns" aria-controls="matrix-scroll" disabled={!edges.previous} onClick={() => moveMatrix(-1)}><Icon name="arrow-right-linear" className="arrow-back" size={17} /></button>
          <button type="button" aria-label="Next comparison columns" aria-controls="matrix-scroll" disabled={!edges.next} onClick={() => moveMatrix(1)}><Icon name="arrow-right-linear" size={17} /></button>
        </div></div>}
      <div className="comparison-matrix" data-columns={items.length}>
        <div className="matrix-scroll" id="matrix-scroll" ref={matrix} onScroll={syncEdges} tabIndex={edges.next || edges.previous ? 0 : undefined} role="region" aria-label="Side-by-side dupe comparison">
          <table>
            <thead><tr><th scope="col"><span className="matrix-scale">1–5 scale</span><span className="matrix-private">Saved to your account</span></th>
              {items.map(p => <th scope="col" key={p.id}>
                <div className="matrix-product">
                  <Link to={`/product/${p.id}`} className="matrix-photo" aria-label={`View ${p.name}`}><Bottle src={p.image} name={p.name} sizes="55px" /></Link>
                  <div><small>{brandById[p.brandId].name}</small><Link to={`/product/${p.id}`} className="matrix-name">{p.name}</Link>
                    <button type="button" className="matrix-review" aria-label={`${state.reviews[p.id] ? 'Edit review for' : 'Rate'} ${p.name}`} onClick={() => rate(p)}>{state.reviews[p.id] ? 'Edit review' : 'Rate dupe'}<Icon name="pen-linear" size={13} /></button></div>
                  <button type="button" className="matrix-remove" aria-label={`Remove ${p.name}`} onClick={() => compare(p.id)}><Icon name="close-circle-linear" size={18} /></button>
                </div>
              </th>)}
            </tr></thead>
            <tbody>
              {CRITERIA.map(c => <MatrixRow key={c.key} label={c.label} items={items} render={p => {
                const review = state.reviews[p.id];
                const value = review?.scores[c.key];
                return value != null ? <strong className="matrix-score">{value}<small>/5</small></strong> : <span className="matrix-unrated">{review ? 'Untested' : 'Not rated'}</span>;
              }} />)}
              <MatrixRow label="Overall" className="matrix-overall" items={items} render={p => {
                const score = averageScore(state.reviews[p.id]?.scores);
                return score ? <><strong className="matrix-score">{score.score.toFixed(1)}<small>/5</small></strong><span className="matrix-coverage">{score.count}/6 rated</span></> : <span className="matrix-unrated">Not rated</span>;
              }} />
            </tbody>
            <tbody>
              <tr className="matrix-group"><th scope="rowgroup" colSpan={items.length + 1}>Price &amp; product details</th></tr>
              <MatrixRow label="Bottle price" items={items} render={p => <>{money(p.price)}{p.available === false && <small className="matrix-coverage">Unavailable</small>}</>} />
              <MatrixRow label="Price per mL" items={items} render={p => pricePerMl(p) != null ? money(pricePerMl(p), 2) : p.format === 'oil' ? 'Oil' : 'Unverified'} />
              <MatrixRow label="Size / format" items={items} render={p => <div className="matrix-size"><BottleSize product={p} /><span>{p.format === 'oil' ? 'Oil' : 'Spray'}</span></div>} />
              <MatrixRow label="Retailer rating" items={items} render={p => <Stars rating={p.vendorRating} count={p.vendorReviewCount} />} />
              <MatrixRow label="Scent notes" items={items} render={p => p.notes.slice(0, 6).join(' · ') || 'Not listed'} />
              <MatrixRow label="Save" items={items} render={p => <SaveButton id={p.id} />} />
            </tbody>
          </table>
        </div>
      </div>
      <details className="compare-inspect">
        <summary>Inspect selected dupes<Icon name="alt-arrow-down-linear" size={18} /></summary>
        <AlternativeExplorer original={original} items={items} />
      </details>
      <SourceNote />
    </> : <section className="compare-start">
      <EmptyState title="Choose an original fragrance" text="Select up to three of its dupes to compare side by side." action="Browse originals" />
      <div className="compare-start-criteria"><h2>Your six rating criteria</h2><ul>
        {CRITERIA.map(c => <li key={c.key}><Icon name={c.icon} size={17} />{c.label}</li>)}
      </ul><Link to="/method" className="text-link">How to rate<Icon name="arrow-right-up-linear" size={14} /></Link></div>
    </section>}
  </div>;
}

function MatrixRow({ label, items, render, className }: { label: string; items: Product[]; render: (p: Product) => ReactNode; className?: string }) {
  return <tr className={className}><th scope="row">{label}</th>{items.map(p => <td key={p.id}>{render(p)}</td>)}</tr>;
}

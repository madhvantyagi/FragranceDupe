import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { money } from './catalog';
import { offerPrice } from './published-offers';
import { Bottle, EmptyState } from './components';
import { searchMatches } from './domain';
import { Icon } from './Icon';
import { SellerMarket, sellerMarketLabel } from './SellerMarket';

type Reference = {
  id: string; name: string; house: string; concentration: string | null;
  image?: string; sourceUrl?: string; sourceLabel?: string; officialPhoto?: boolean;
};
export type DupeCard = {
  id: string; name: string; brand: string; image: string;
  format: 'spray' | 'oil' | 'multiple'; price: number | null; sizeMl: number | null;
  marketCountry?: string | null;
  currency?: string;
};
const formatLabels = { spray: 'Sprays', oil: 'Perfume oils', multiple: 'Multiple formats' };

export function StudioDupeFilters<Item extends DupeCard>({ items, children, mobileDisclosure = false }: {
  items: Item[]; children: (matches: Item[], reset: () => void) => ReactNode;
  mobileDisclosure?: boolean;
}) {
  const filterId = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [brand, setBrand] = useState('');
  const [format, setFormat] = useState('');
  const [query, setQuery] = useState('');
  const brands = [...new Set(items.map(item => item.brand))].sort((a, b) => a.localeCompare(b));
  const matches = items.filter(item => (!brand || item.brand === brand) && (!format || item.format === format)
    && searchMatches(`${item.name} ${item.brand}`, query));
  const reset = () => { setBrand(''); setFormat(''); setQuery(''); };
  const filtered = Boolean(brand || format || query.trim());

  if (items.length < 2) return <>{children(items, reset)}</>;

  return <>
    <div className="studio-filters" data-mobile-filters={mobileDisclosure ? (filtersOpen ? 'open' : 'closed') : undefined}>
      {mobileDisclosure && <button type="button" className="studio-filter-toggle" aria-expanded={filtersOpen}
        aria-controls={filterId} onClick={() => setFiltersOpen(value => !value)}>
        <Icon name="tuning-2-linear" size={17} /><span>Filter dupes</span>
        {filtered && <span className="studio-filter-count">{matches.length} of {items.length}</span>}
        <Icon name="alt-arrow-down-linear" size={16} />
      </button>}
      <div className="studio-filter-fields" id={filterId}>
        <label className="filter-search"><Icon name="magnifer-linear" size={18} />
          <input aria-label="Search alternatives" placeholder="Search dupe names" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        <label className="select-wrap"><span className="sr-only">Filter by brand</span>
          <select value={brand} onChange={event => setBrand(event.target.value)}>
            <option value="">All brands</option>{brands.map(name => <option key={name}>{name}</option>)}
          </select><Icon name="alt-arrow-down-linear" size={14} />
        </label>
        <label className="select-wrap"><span className="sr-only">Fragrance format</span>
          <select value={format} onChange={event => setFormat(event.target.value)}>
            <option value="">All formats</option>
            <option value="spray">{formatLabels.spray}</option>
            <option value="oil">{formatLabels.oil}</option>
            {items.some(item => item.format === 'multiple') && <option value="multiple">{formatLabels.multiple}</option>}
          </select><Icon name="alt-arrow-down-linear" size={14} />
        </label>
        <span className="filter-result" aria-live="polite">{matches.length} {matches.length === 1 ? 'dupe' : 'dupes'}</span>
      </div>
    </div>
    {children(matches, reset)}
  </>;
}

export function DupeDeck<Item extends DupeCard>({ original, items, onReset, membership, renderDetails }: {
  original: Reference;
  items: Item[];
  onReset?: () => void;
  membership: (item: Item) => ReactNode;
  renderDetails: (item: Item, select: (id: string) => void) => ReactNode;
}) {
  const [activeId, setActiveId] = useState(items[0]?.id ?? '');
  const [railStart, setRailStart] = useState(true);
  const [railEnd, setRailEnd] = useState(false);
  const rail = useRef<HTMLDivElement>(null);
  const carousel = useRef<HTMLDivElement>(null);
  const choices = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLDivElement>(null);
  const scrollBehavior = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  const scrollTo = (element: HTMLElement | null) => element?.scrollIntoView?.({ behavior: scrollBehavior(), block: 'start' });
  const readDetails = (id: string) => {
    setActiveId(id);
    scrollTo(details.current);
    details.current?.focus({ preventScroll: true });
  };
  const chooseAnother = () => {
    const selected = rail.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    const scroller = carousel.current;
    if (selected && scroller) {
      const card = selected.getBoundingClientRect();
      const left = scroller.getBoundingClientRect().left + scroller.clientLeft;
      const right = left + scroller.clientWidth;
      const offset = card.left < left ? card.left - left : Math.max(0, card.right - right);
      if (offset) scroller.scrollBy({ left: offset, behavior: 'instant' });
    }
    scrollTo(choices.current);
    selected?.focus({ preventScroll: true });
  };
  const updateRail = () => {
    const element = carousel.current;
    if (!element) return;
    setRailStart(element.scrollLeft < 4);
    setRailEnd(element.scrollLeft + element.clientWidth >= element.scrollWidth - 4);
  };
  useEffect(() => {
    updateRail();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(updateRail);
    if (carousel.current) observer?.observe(carousel.current);
    window.addEventListener('resize', updateRail);
    return () => { observer?.disconnect(); window.removeEventListener('resize', updateRail); };
  }, [items.length]);
  const browse = (direction: number) => {
    const element = carousel.current;
    element?.scrollBy?.({ left: direction * element.clientWidth * .85, behavior: scrollBehavior() });
  };
  const active = items.find(item => item.id === activeId) ?? items[0];
  if (!active) return <EmptyState title="No alternatives match." text="Try another name, brand, or format."
    to={`/fragrance/${original.id}`} action="Show all alternatives" onAction={onReset} />;

  const navigate = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % items.length;
    else if (event.key === 'ArrowLeft') next = (index + items.length - 1) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else return;
    event.preventDefault();
    setActiveId(items[next].id);
    rail.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  return <div className="alternative-explorer">
    <div className="inspection-instruction" ref={choices}>
      <h2>Dupes</h2>
      {!(railStart && railEnd) && <div className="dupe-rail-controls">
        <button type="button" disabled={railStart} onClick={() => browse(-1)} aria-label="Previous dupes"><Icon name="arrow-right-linear" size={17} className="arrow-back" /></button>
        <button type="button" disabled={railEnd} onClick={() => browse(1)}>Next dupes<Icon name="arrow-right-linear" size={17} /></button>
      </div>}
    </div>
    <div className="specimen-deck">
      <aside className="original-specimen">
        <span className="specimen-label">Original fragrance</span>
        <Bottle src={original.image ?? ''} name={`${original.house} ${original.name}`}
          className={original.officialPhoto ? 'official-reference-photo' : undefined} priority sizes="(max-width: 760px) 85px, 238px" />
        <div>
          <span>{original.house}</span><h2>{original.name}</h2>
          <p>{original.concentration || 'Edition unspecified'}</p>
          {original.sourceUrl && <a href={original.sourceUrl} target="_blank" rel="noreferrer">{original.sourceLabel ?? `View at ${original.house}`}<Icon name="arrow-right-up-linear" size={14} /></a>}
        </div>
      </aside>
      <div className="alternative-rail" data-single={items.length === 1 ? 'true' : undefined} ref={carousel} onScroll={updateRail}>
        <div className="alternative-tabs" role="tablist" aria-label="Choose a dupe" ref={rail}>
          {items.map((item, index) => {
            const selected = item.id === active.id;
            const market = sellerMarketLabel(item.marketCountry);
            return <button key={item.id} id={`tab-${item.id}`} type="button" role="tab"
              aria-label={`View ${item.name} by ${item.brand}${market ? `. ${market}` : ''}`}
              aria-selected={selected} aria-controls={`detail-${original.id}`}
              tabIndex={selected ? 0 : -1} onClick={() => readDetails(item.id)} onKeyDown={event => navigate(event, index)}
              className={`alternative-tab ${selected ? 'is-viewing' : ''}`}>
              <span className="viewing-label">{selected && <>Selected<Icon name="check-circle-linear" size={15} /></>}</span>
              <Bottle src={item.image} name={item.name} sizes="(max-width: 1280px) 194px, 240px" priority={index < 3} />
              <span className="alternative-tab-identity">
                <strong className="alternative-tab-name">{item.name}</strong>
                <span className="alternative-tab-brand">{item.brand}</span>
              </span>
              <span className="alternative-tab-meta">
                <span className="alternative-tab-offer">{item.price != null && item.currency
                  ? offerPrice(item.price, item.currency) : money(item.price)}
                  <small>{item.sizeMl ? ` / ${item.sizeMl} mL` : item.price != null ? ' · size unverified' : ''}
                    {item.format === 'oil' ? ' · Oil' : item.format === 'multiple' ? ' · Multiple formats' : ''}</small>
                </span>
                <SellerMarket country={item.marketCountry} />
              </span>
            </button>;
          })}
        </div>
        <div className="alternative-membership">{items.map(item => <div key={item.id}>{membership(item)}</div>)}</div>
      </div>
    </div>
    <p className="sr-only" role="status">Viewing {active.name} details</p>
    <div className="details-reading-bar"><h2>Dupe details</h2>
      {items.length > 1 && <button type="button" onClick={chooseAnother}><Icon name="alt-arrow-down-linear" size={16} className="arrow-up" />Choose another dupe</button>}
    </div>
    <div className="inspection-panel" id={`detail-${original.id}`} ref={details} tabIndex={-1} role="tabpanel" aria-labelledby={`tab-${active.id}`}>
      {renderDetails(active, setActiveId)}
    </div>
  </div>;
}

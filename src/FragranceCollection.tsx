import { useEffect, useId, useRef, useState } from 'react';
import { brandById, originals, products } from './catalog';
import { canSearch, catalogSearchPath, useCatalog } from './catalog-api';
import type { CatalogIndex } from './catalog-api';
import { collectionDupe, collectionOriginal } from './collection-fragrances';
import { collectionKey } from './collection-storage';
import { Bottle, Link } from './components';
import { useBench } from './context';
import { searchMatches } from './domain';
import { Icon } from './Icon';
import type { CollectionEntry, CollectionFragrance, CollectionShelf } from './types';

const shelfLabels = { wishlist: 'Want to buy', owned: 'I own' };
const shelves = ['wishlist', 'owned'] as const;

export default function FragranceCollection({ initialShelf }: { initialShelf: CollectionShelf }) {
  const [shelf, setShelf] = useState(initialShelf);
  const [pickerOpen, setPickerOpen] = useState(false);
  const { state, status, setCollection } = useBench();
  const heading = useId();
  const picker = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  const wishlistButton = useRef<HTMLButtonElement>(null);
  const ownedButton = useRef<HTMLButtonElement>(null);
  const collection = state.collection ?? [];
  const wishlist = collection.filter(item => item.shelf === 'wishlist');
  const owned = collection.filter(item => item.shelf === 'owned');
  const items = shelf === 'wishlist' ? wishlist : owned;

  function updateEntry(item: CollectionEntry, destination: CollectionShelf | null) {
    setCollection(item, destination);
    (shelf === 'wishlist' ? wishlistButton : ownedButton).current?.focus();
  }

  return <section className="profile-collection" aria-labelledby={heading}>
    <header className="profile-collection-head">
      <h2 id={heading}>Fragrance collection</h2>
      <button type="button" ref={addButton} className="button primary" disabled={status !== 'ready'} aria-expanded={pickerOpen}
        aria-controls={picker} onClick={() => setPickerOpen(open => !open)}>
        <Icon name={pickerOpen ? 'close-circle-linear' : 'add-circle-linear'} size={19} />
        {pickerOpen ? 'Close search' : 'Add fragrance'}
      </button>
    </header>
    <div className="profile-shelves" role="group" aria-label="Collection shelves">
      {shelves.map(value => <button key={value} type="button" aria-pressed={shelf === value}
        ref={value === 'wishlist' ? wishlistButton : ownedButton} onClick={() => setShelf(value)}>
        {shelfLabels[value]} <span>{value === 'wishlist' ? wishlist.length : owned.length}</span>
      </button>)}
    </div>
    <div id={picker} hidden={!pickerOpen}>
      {pickerOpen && <CollectionPicker shelf={shelf} collection={collection} add={setCollection}
        close={() => { setPickerOpen(false); addButton.current?.focus(); }} />}
    </div>
    {status === 'loading' ? <p className="profile-collection-status" role="status">Loading your collection…</p>
      : status === 'error' ? <p className="profile-collection-status">Your collection is unavailable. Use Try again at the top of the page.</p>
      : items.length ? <ul className="profile-bottles">{items.map(item => <li key={collectionKey(item)} className="profile-bottle">
      <Bottle src={item.image} name={item.name} sizes="(max-width: 560px) 80px, 120px" />
      <div className="profile-bottle-name"><p>{item.house}</p><h3><CollectionName item={item} /></h3>
        {item.edition && <p>{item.edition}</p>}
      </div>
      <div className="profile-bottle-actions">
        <button type="button" className="text-link" onClick={() => updateEntry(item, shelf === 'wishlist' ? 'owned' : 'wishlist')}
          aria-label={shelf === 'wishlist' ? `Mark ${item.name} as owned` : `Move ${item.name} to wishlist`}>
          {shelf === 'wishlist' ? 'Mark as owned' : 'Move to wishlist'}
        </button>
        <button type="button" className="icon-button" onClick={() => updateEntry(item, null)}
          aria-label={`Remove ${item.name} from collection`} title="Remove from collection"><Icon name="trash-bin-trash-linear" size={18} /></button>
      </div>
    </li>)}</ul> : <div className="profile-empty">
      <Icon name={shelf === 'wishlist' ? 'bookmark-linear' : 'check-circle-linear'} size={27} />
      <div><h3>{shelf === 'wishlist' ? 'Your wishlist is empty' : 'Your shelf is empty'}</h3>
        <p>{shelf === 'wishlist' ? 'Add a fragrance you’d like to sample or buy.' : 'Add a bottle you own or move one over from your wishlist.'}</p></div>
    </div>}
  </section>;
}

function CollectionName({ item }: { item: CollectionEntry }) {
  if (item.kind === 'listing') return item.sourceUrl ? <a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.name}</a> : item.name;
  return <Link to={`/${item.kind === 'original' ? 'catalog' : 'product'}/${item.id}`}>{item.name}</Link>;
}

function CollectionPicker({ shelf, collection, add, close }: {
  shelf: CollectionShelf; collection: CollectionEntry[];
  add: (item: CollectionFragrance, shelf: CollectionShelf) => void; close: () => void;
}) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const search = query.trim();
  const eligible = !!search && canSearch(search);
  const { result, retry } = useCatalog<CatalogIndex>(eligible ? catalogSearchPath(search) : null, 180);
  const matches = new Map<string, CollectionFragrance>();
  for (const original of result?.data?.originals.slice(0, 8) ?? []) matches.set(original.id, collectionOriginal(original));
  if (!search || eligible) for (const original of originals) {
    if (matches.size >= (search ? 8 : 3)) break;
    if (!matches.has(original.id) && searchMatches(`${original.house} ${original.name} ${original.concentration}`, search)) {
      matches.set(original.id, collectionOriginal(original));
    }
  }
  const dupes = eligible ? products.filter(p => searchMatches(`${p.name} ${brandById[p.brandId].name}`, search)).slice(0, 4) : [];
  const results = [...matches.values(), ...dupes.map(collectionDupe)];
  const catalogError = eligible && (result?.status === 'error' || result?.status === 'limited');
  return <div className="profile-picker" onKeyDown={event => { if (event.key === 'Escape') close(); }}>
    <label className="profile-picker-field"><Icon name="magnifer-linear" size={20} />
      <input ref={input}
        type="search" autoComplete="off" maxLength={160} value={query} onChange={event => setQuery(event.target.value)}
        aria-label="Find a fragrance" placeholder="Search by fragrance or brand" />
    </label>
    <div className="profile-picker-status" role="status">
      {search && !eligible && <p>Type at least two characters to search.</p>}
      {eligible && !result && <p>Searching the catalog…</p>}
      {catalogError && <p>Full catalog search is temporarily unavailable. <button type="button" className="text-link" onClick={retry}>Try again</button></p>}
      {eligible && result && !catalogError && !results.length && <p>No fragrances match your search.</p>}
    </div>
    {!!results.length && <ul className="profile-picker-results">{results.map(item => {
      const existing = collection.find(entry => collectionKey(entry) === collectionKey(item));
      return <li key={collectionKey(item)}>
        <button type="button" aria-disabled={Boolean(existing)}
          aria-label={existing ? `${item.house} ${item.name} is in ${shelfLabels[existing.shelf]}` : `Add ${item.house} ${item.name} to ${shelfLabels[shelf]}`}
          onClick={() => { if (!existing) add(item, shelf); }}>
          <span><strong>{item.name}</strong><small>{[item.house, item.edition].filter(Boolean).join(' · ')}</small></span>
          <span>{existing ? <><Icon name="check-circle-linear" size={17} />{shelfLabels[existing.shelf]}</> : <><Icon name="add-circle-linear" size={17} />Add</>}</span>
        </button>
      </li>;
    })}</ul>}
  </div>;
}

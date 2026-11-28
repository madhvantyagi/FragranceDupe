import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Bottle, Link } from './components';
import { Icon } from './Icon';
import { SellerMarket } from './SellerMarket';
import { CATALOG_ROOT, useCatalog } from './catalog-api';
import { searchMatches } from './domain';
import { noteArtwork } from './note-artwork';
import manifest from './data/note-search.json';

type Match = {
  listing_id: number; dupe_brand: string; dupe_name: string; dupe_image_url: string | null;
  dupe_product_url: string; original_id: string; original_house: string; original_name: string;
  market_country?: string | null;
};
type NoteResults = { dupes: Match[]; nextOffset: number | null };

type NoteOption = { label: string; image: string | null; frequency: number };
const options = new Map(Object.entries(manifest.notes as Record<string, NoteOption>));
const aliases = new Map<string, string[]>();
for (const [alias, key] of Object.entries(manifest.aliases)) {
  aliases.set(key, [...(aliases.get(key) ?? []), alias]);
}
const sortedOptions = [...options].sort(([, a], [, b]) => a.label.localeCompare(b.label));
const featured = ['bergamot', 'rose', 'vanilla', 'sandalwood', 'cedar', 'vetiver'];

function NoteThumbnail({ image, size }: { image: string; size: number }) {
  const thumbnail = image.replace(/^\/images\/notes\//, '/images/note-thumbnails/');
  return <img src={thumbnail} alt="" width={size} height={size} decoding="async"
    onError={event => { if (event.currentTarget.getAttribute('src') !== image) event.currentTarget.src = image; }} />;
}

function initialNotes() {
  const query = new URLSearchParams(window.location.hash.split('?')[1]);
  return [...new Set(query.getAll('note'))].filter(key => options.has(key)).slice(0, 3);
}

function NoteCredits() {
  return <section className="container note-page">
    <div className="breadcrumb"><Link to="/notes">Notes</Link></div>
    <header className="page-heading"><h1>Note image credits</h1></header>
    <p>Photographs were resized and converted to WebP.</p>
    <ul className="note-credits">
      {Object.entries(manifest.photos).map(([path, photo]) => <li key={path}>
        <a href={photo.source} target="_blank" rel="noreferrer">{photo.title.replace(/^File:/, '')}</a>
        <span>{photo.artist} · <a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a></span>
      </li>)}
    </ul>
  </section>;
}

export default function NoteSearch({ credits }: { credits: boolean }) {
  return credits ? <NoteCredits /> : <FindByNote />;
}

function FindByNote() {
  const [selected, setSelected] = useState(initialNotes);
  const [offset, setOffset] = useState(0);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const query = new URLSearchParams({ offset: String(offset) });
  for (const note of [...selected].sort()) query.append('note', note);
  const { result, retry } = useCatalog<NoteResults>(selected.length ? CATALOG_ROOT + '?' + query : null, 140);
  const data = result?.data;
  useEffect(() => {
    function sync() {
      if (window.location.hash.split('?')[0] !== '#/notes') return;
      setSelected(initialNotes());
      setOffset(0);
    }
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  function select(next: string[]) {
    setSelected(next);
    setOffset(0);
    const params = new URLSearchParams();
    for (const note of next) params.append('note', note);
    window.history.replaceState(null, '', '#/notes' + (params.size ? '?' + params : ''));
  }

  function toggle(key: string) {
    if (selected.includes(key)) select(selected.filter(note => note !== key));
    else if (selected.length < 3) select([...selected, key]);
  }

  function changePage(next: number) {
    setOffset(next);
    resultsHeading.current?.focus();
  }

  return <section className="container note-page">
    <header className="page-heading">
      <h1>Find fragrances by note</h1>
      <p>Choose up to three notes to find dupes that list all of them.</p>
    </header>
    <div className="note-controls">
      <NotePicker selected={selected} onPick={toggle} />
      {selected.length > 0 && <div className="note-selections" aria-label="Selected notes">
        {selected.map(key => {
          const { label, image } = options.get(key)!;
          return <button key={key} type="button" aria-label={'Remove ' + label} onClick={() => toggle(key)}>
            {image && <NoteThumbnail image={image} size={25} />}{label}<span aria-hidden="true">×</span>
          </button>;
        })}
        <button className="text-link note-reset" onClick={() => select([])}>Clear all</button>
      </div>}
    </div>
    <ul className="featured-notes" aria-label="Popular fragrance notes">
      {featured.map(key => {
        const note = options.get(key);
        if (!note) return null;
        const { label } = note;
        const image = noteArtwork.get(key) ?? note.image;
        const active = selected.includes(key);
        return <li key={key}><button className="featured-note" aria-pressed={active}
          disabled={!active && selected.length === 3} onClick={() => toggle(key)}>
          {image && <span className="featured-note-photo">
            <img src={image} alt="" width="520" height="390" decoding="async" />
          </span>}
          <span className="featured-note-label">{label}{active && <Icon name="check-circle-linear" size={16} />}</span>
        </button></li>;
      })}
    </ul>
    {selected.length > 0 && <section className="note-matches" aria-labelledby="notes-results-heading">
      <h2 id="notes-results-heading" ref={resultsHeading} tabIndex={-1}>Matching fragrances</h2>
      <div aria-live="polite">
        {!result && <p>Finding fragrances…</p>}
        {result?.stale && <p>Showing recently cached matches.</p>}
        {result && !data && <p>{result.status === 'limited' ? 'Please wait a moment before searching again.' : 'Fragrance matches are temporarily unavailable.'}{' '}
          <button className="text-link" onClick={retry}>Try again</button></p>}
        {data && data.dupes.length === 0 && <p>No dupes list all of these notes. Try removing one.</p>}
      </div>
      {data && data.dupes.length > 0 && <ul className="note-fragrances">
        {data.dupes.map((match, index) => <li key={match.listing_id}>
          <Bottle src={match.dupe_image_url ?? ''} name={match.dupe_name} priority={index < 3} sizes="220px" />
          <div className="note-fragrance-copy">
            <p className="eyebrow">{match.dupe_brand}</p>
            <h3>{match.dupe_name}</h3>
            <SellerMarket country={match.market_country} />
            <Link to={'/catalog/' + match.original_id}>Dupes for {match.original_house} {match.original_name}</Link>
            {match.dupe_product_url.startsWith('https://') && <a className="note-product-link" href={match.dupe_product_url}
              target="_blank" rel="noreferrer">View product <Icon name="arrow-right-up-linear" size={14} /></a>}
          </div>
        </li>)}
      </ul>}
      {data && (offset > 0 || data.nextOffset !== null) && <nav className="verified-pages" aria-label="Fragrance results pages">
        <button className="button outline" disabled={!offset} onClick={() => changePage(offset - 24)}>Previous</button>
        <span>Page {offset / 24 + 1}</span>
        <button className="button outline" disabled={data.nextOffset === null}
          onClick={() => { if (data.nextOffset !== null) changePage(data.nextOffset); }}>Next</button>
      </nav>}
    </section>}
  </section>;
}

export function NotePicker({ selected, onPick, label = 'Add a note' }: {
  selected: string[]; onPick: (key: string) => void; label?: string;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const full = selected.length >= 3;
  const term = query.trim();
  const prefix = term.toLowerCase();
  const matchPriority = (key: string, label: string) => {
    const name = label.toLowerCase();
    if (name === prefix || key === prefix) return 3;
    if (name.startsWith(prefix) || key.startsWith(prefix)) return 2;
    return Number((aliases.get(key) ?? []).some(alias => alias.startsWith(prefix)));
  };
  const matches = term ? sortedOptions.filter(([key, { label }]) => !selected.includes(key)
    && searchMatches([label, key, ...(aliases.get(key) ?? [])].join(' '), term))
    .sort(([aKey, a], [bKey, b]) => matchPriority(bKey, b.label) - matchPriority(aKey, a.label)
      || b.frequency - a.frequency).slice(0, 8) : [];
  const expanded = open && !full && !!term;
  const optionId = (index: number) => `${id}-option-${index}`;
  const close = () => { setOpen(false); setHighlight(-1); };

  function pick(key: string) {
    onPick(key);
    setQuery('');
    close();
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      close();
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && matches.length) {
      event.preventDefault();
      const next = !expanded || highlight < 0
        ? event.key === 'ArrowDown' ? 0 : matches.length - 1
        : (highlight + (event.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length;
      setOpen(true);
      setHighlight(next);
      document.getElementById(optionId(next))?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Enter' && expanded && matches.length) {
      event.preventDefault();
      pick(matches[Math.max(0, highlight)][0]);
    }
  }

  return <div className="note-picker">
    <label htmlFor={id}>{label}</label>
    <div className="note-picker-field">
      <Icon name="magnifer-linear" size={19} />
      <input id={id} role="combobox" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={expanded ? `${id}-results` : undefined}
        aria-activedescendant={expanded && matches[highlight] ? optionId(highlight) : undefined}
        value={query} disabled={full} maxLength={100} autoComplete="off"
        placeholder={full ? 'Three notes selected' : 'Search for a note'} onKeyDown={navigate}
        onChange={event => { setQuery(event.target.value); setHighlight(-1); setOpen(true); }}
        onFocus={() => setOpen(true)} onBlur={close} />
    </div>
    {expanded && <div className="note-picker-popup">
      <ul id={`${id}-results`} role="listbox" aria-label="Matching notes">
        {matches.map(([key, { label, image }], index) => <li key={key} id={optionId(index)} role="option"
          aria-selected={highlight === index} onMouseDown={event => event.preventDefault()} onClick={() => pick(key)}>
          {image && <NoteThumbnail image={image} size={28} />}
          {label}
        </li>)}
      </ul>
      {!matches.length && <p role="status">No notes match your search.</p>}
    </div>}
  </div>;
}

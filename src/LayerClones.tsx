import { useEffect, useRef, useState } from 'react';
import { Bottle } from './components';
import { CATALOG_ROOT, useCatalog } from './catalog-api';
import { NotePicker } from './NoteSearch';
import { noteArtwork } from './note-artwork';
import { blendProfile, phases, resolveNote } from './layering';
import type { LayerClone } from './layering';
import { BlendMap } from './BlendMap';
import bottleThumbnails from './data/bottle-thumbnails.json';
import './layers.css';

const slotNames = ['First', 'Second', 'Third'];
const shortcuts = ['bergamot', 'rose', 'vanilla'].map(key => {
  const note = resolveNote(key);
  return { ...note, image: noteArtwork.get(note.key) ?? note.image };
});

function ClonePicker({ slots, initialNote, onPick, close }: {
  slots: (LayerClone | null)[]; initialNote: string; onPick: (clone: LayerClone) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState(initialNote);
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams({ note, offset: String(offset) });
  const { result, retry } = useCatalog<{ dupes: LayerClone[]; nextOffset: number | null }>(CATALOG_ROOT + '?' + params);
  const data = result?.data;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  function changePage(next: number) {
    setOffset(next);
    dialog.current?.scrollTo(0, 0);
    results.current?.scrollTo(0, 0);
  }

  return <dialog ref={dialog} className="layer-dialog" aria-labelledby="clone-picker-title"
    onCancel={event => { event.preventDefault(); close(); }}>
    <header><h2 id="clone-picker-title">Choose a clone</h2><button className="layer-close" onClick={close} aria-label="Close clone picker">×</button></header>
    <NotePicker selected={[]} onPick={key => { setNote(key); changePage(0); }} label="Find clones by note" />
    <div className="layer-picker-results" ref={results} aria-label="Clone results" role="region" tabIndex={0}>
      <h3>Clones with {resolveNote(note).label}</h3>
      {!data && <div role="status">{result ? <>Catalog {result.status === 'limited' ? 'rate limit reached.' : 'temporarily unavailable.'} <button className="text-link" onClick={retry}>Try again</button></> : 'Finding clones…'}</div>}
      {data && !data.dupes.length && <p role="status">No clones list this note. Try another note.</p>}
      <ul className="layer-results">{data?.dupes.map(clone => {
        const selected = slots.some(slot => slot?.listing_id === clone.listing_id);
        return <li key={clone.listing_id}><button disabled={selected} onClick={() => onPick(clone)}>
          <Bottle src={clone.dupe_image_url || ''} name={clone.dupe_name} sizes="48px" />
          <span><small>{clone.dupe_brand}</small><strong>{clone.dupe_name}</strong></span>
          <span className="layer-result-action">{selected ? 'Added' : 'Add +'}</span>
        </button></li>;
      })}</ul>
      {data && (offset > 0 || data.nextOffset != null) && <nav className="verified-pages" aria-label="Clone result pages">
        <button disabled={!offset} onClick={() => changePage(offset - 24)}>Previous</button>
        <span>Page {1 + offset / 24}</span>
        <button disabled={data.nextOffset == null} onClick={() => { if (data.nextOffset != null) changePage(data.nextOffset); }}>Next</button>
      </nav>}
    </div>
  </dialog>;
}

function CloneCard({ clone, slot, choose, remove }: {
  clone: LayerClone | null; slot: number; choose: () => void; remove: () => void;
}) {
  const listed = new Map(phases.flatMap(([phase]) => (clone?.[phase] ?? []).map(raw => {
    const note = resolveNote(raw);
    return [note.key, note] as const;
  })));
  const bottlePhoto = clone?.dupe_image_url;
  const tintPhoto = (bottlePhoto && (bottleThumbnails as Record<string, string>)[bottlePhoto])
    || [...listed.values()].find(note => note.image)?.image;
  return <article className={'layer-card layer-' + slot} aria-label={slotNames[slot] + ' layer'} data-filled={!!clone}>
    {tintPhoto && <div className="layer-tint" aria-hidden="true"><img src={tintPhoto} alt="" loading="lazy" decoding="async" /></div>}
    <div className="layer-card-label"><span>{slotNames[slot]} layer</span>
      {clone && <button onClick={remove} aria-label={'Remove ' + clone.dupe_name}>Remove</button>}</div>
    {clone ? <div className="layer-specimen" key={clone.listing_id}>
      <Bottle src={clone.dupe_image_url || ''} name={clone.dupe_name} sizes="(max-width: 650px) 76px, 130px" />
      <small>{clone.dupe_brand}</small><h3>{clone.dupe_name}</h3>
      <ul className="layer-chips" aria-label="Listed notes">{[...listed.values()].map(note => <li key={note.key}>
        {note.image && <img src={note.image.replace('/notes/', '/note-thumbnails/')} alt="" loading="lazy" />}{note.label}
      </li>)}</ul>
      {!listed.size && <p>Note list unavailable.</p>}
    </div> : <button className="layer-add" onClick={choose} aria-label={'Choose clone for ' + slotNames[slot].toLowerCase() + ' layer'}>
      <span aria-hidden="true">＋</span>Choose a clone
    </button>}
  </article>;
}

export default function LayerClones() {
  const [slots, setSlots] = useState<(LayerClone | null)[]>([null, null, null]);
  const [picker, setPicker] = useState<{ slot: number; note: string } | null>(null);
  const count = slots.filter(Boolean).length;
  const profile = blendProfile(slots);
  const update = (slot: number, clone: LayerClone | null) =>
    setSlots(current => current.map((entry, index) => index === slot ? clone : entry));
  return <div className="container layers-page">
    <header className="layer-intro"><div><h1>Layer Colognes</h1>
      <p>Layer up to 3 colognes. Pick a note to find a bottle, then explore how your blend changes from opening to dry-down.</p></div>
      <div className="layer-shortcuts" aria-label="Find clones by a popular note">
        {shortcuts.map(note => <button key={note.key} disabled={count === 3}
          aria-label={'Find clones with ' + note.label} onClick={() => setPicker({ slot: slots.indexOf(null), note: note.key })}>
          {note.image && <img src={note.image} alt="" decoding="async" />}<span>{note.label}</span>
        </button>)}
      </div>
    </header>
    <section aria-labelledby="layer-bench-title"><div className="layer-section-head"><h2 id="layer-bench-title">Your blend</h2>
      <span aria-live="polite">{count} of 3 layers</span></div>
      <div className="layer-slots">{slots.map((clone, i) => <CloneCard key={i} clone={clone} slot={i}
        choose={() => setPicker({ slot: i, note: 'bergamot' })} remove={() => update(i, null)} />)}</div>
    </section>
    {count > 0 && <><BlendMap profile={profile} slots={slots} />
      <details className="layer-profile"><summary>Compare individual notes by stage</summary>
      <p>Each colored segment marks a cologne that lists the note in this stage.</p>
      <ul className="layer-legend">{slots.map((clone, i) => clone && <li key={i} className={'layer-' + i}><i />{clone.dupe_name}</li>)}</ul>
      <div className="layer-stages">{profile.filter(stage => stage.rows.length).map(stage => <section key={stage.phase}>
        <h3>{stage.title}</h3><ul>{stage.rows.map(row => <li key={row.key}>
          <div className="layer-graph-label"><span>{row.label}</span><small>{row.slots.length}/{count}</small></div>
          <div className="layer-track" aria-label={row.slots.map(i => slots[i]?.dupe_name).join(', ')}>
            {row.slots.map(i => <i key={i} className={'layer-' + i} style={{ width: (100 / count) + '%' }} />)}
          </div>
        </li>)}</ul>
      </section>)}</div>
      {!profile.some(stage => stage.rows.length) && <p>No published notes for these clones.</p>}
    </details></>}
    {picker && <ClonePicker slots={slots} initialNote={picker.note} close={() => setPicker(null)}
      onPick={clone => { update(picker.slot, clone); setPicker(null); }} />}
  </div>;
}

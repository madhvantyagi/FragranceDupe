import type { CSSProperties } from 'react';
import { Bottle } from './components';
import { CATALOG_ROOT, useCatalog } from './catalog-api';
import { blendGap, blendJourney, blendSummary, groups, pickSuggestion, stageLead } from './blend';
import type { BlendNote } from './blend';
import type { LayerClone } from './layering';

type Props = { slots: (LayerClone | null)[]; onAdd: (clone: LayerClone) => void };
type Stage = ReturnType<typeof blendJourney>['journey'][number];

export const inspiredBy = (clone: LayerClone) =>
  clone.original_name ? [clone.original_house, clone.original_name].filter(Boolean).join(' ') : null;

const thumb = (image: string) => image.replace('/notes/', '/note-thumbnails/');
const percent = (share: number) => Math.round(share * 100) + '%';

function NoteChips({ notes, label }: { notes: BlendNote[]; label: string }) {
  return <ul className="blend-chips" aria-label={label}>{notes.map(note => <li key={note.key}>
    {note.image ? <img src={thumb(note.image)} alt="" loading="lazy" />
      : <span className="blend-note-initial" aria-hidden="true">{note.label.slice(0, 1)}</span>}
    {note.label}
  </li>)}</ul>;
}

const SHOWN = 3;

// One stage of the day on its own paper panel: what it is, who leads it, the main scent families
// as slim bars with the notes behind them, and any smaller families folded into one line.
function StageBlock({ stage, slots, multiple }: { stage: Stage; slots: Props['slots']; multiple: boolean }) {
  const lead = stageLead(stage);
  const rows = groups.flatMap((group, index) => stage.shares[index] > 0
    ? [{ group, index, share: stage.shares[index], notes: stage.notes.filter(note => note.group === index) }] : [])
    .sort((a, b) => Number(a.group.key === 'Other') - Number(b.group.key === 'Other') || b.share - a.share || a.index - b.index);
  const shown = rows.slice(0, SHOWN);
  const rest = rows.slice(SHOWN);
  const source = lead === 'even' ? 'Even mix of your colognes'
    : lead != null ? 'Mostly from ' + slots[lead]!.dupe_name
    : multiple && stage.total ? 'Only from ' + slots[stage.bySlot.findIndex(count => count > 0)]!.dupe_name : null;
  return <li className="blend-stage" data-empty={!stage.total}>
    <header>
      <h3>{stage.title}<span>{stage.hint}</span></h3>
      <p>{stage.about}</p>
      {source && <p className="blend-source">{source}</p>}
    </header>
    {stage.total ? <>
      <ul className="blend-meters" aria-label={stage.title + ' by scent family'}>{shown.map((row, rank) =>
        <li key={row.group.key} data-lead={rank === 0}>
          <div className="blend-meter-head"><strong>{row.group.name}</strong><span>{percent(row.share)}</span></div>
          <div className="blend-meter" aria-hidden="true"><i style={{ '--share': row.share } as CSSProperties} /></div>
          <p>{row.notes.map(note => note.label).join(', ')}</p>
        </li>)}</ul>
      {rest.length > 0 && <p className="blend-also">Also {rest.map(row => `${row.group.name.toLowerCase()} ${percent(row.share)}`).join(' · ')}</p>}
    </> : <p className="blend-none">No notes listed for this stage.</p>}
  </li>;
}

function Suggestion({ gap, slots, notes, onAdd }: {
  gap: NonNullable<ReturnType<typeof blendGap>>; slots: Props['slots']; notes: Set<string>; onAdd: Props['onAdd'];
}) {
  const { result } = useCatalog<{ dupes: LayerClone[] }>(CATALOG_ROOT + '?' + new URLSearchParams({ note: gap.note, offset: '0' }));
  const clone = result?.data ? pickSuggestion(result.data.dupes, slots, notes) : null;
  return <section className="blend-card blend-gap" aria-labelledby="blend-gap-title">
    <small className="blend-eyebrow">Fill the gap</small>
    <h3 id="blend-gap-title">{gap.title}</h3>
    <p className="blend-lede">{gap.line}</p>
    {clone && <div className="blend-suggestion">
      <Bottle src={clone.dupe_image_url || ''} name={clone.dupe_name} sizes="52px" />
      <span><small>{clone.dupe_brand}</small><strong>{clone.dupe_name}</strong>
        {inspiredBy(clone) && <span className="inspired-line">Inspired by {inspiredBy(clone)}</span>}</span>
      <button onClick={() => onAdd(clone)} aria-label={'Add ' + clone.dupe_name + ' to your blend'}>Add</button>
    </div>}
  </section>;
}

export function BlendStory({ slots, onAdd }: Props) {
  const { journey, shared, adds, families } = blendJourney(slots);
  const filled = slots.flatMap((clone, slot) => clone ? [{ clone, slot }] : []);
  const multiple = filled.length > 1;
  const summary = blendSummary(journey);
  const gap = filled.length < 3 ? blendGap(families) : null;
  const blendNotes = new Set([...shared, ...adds.flat()].map(note => note.key));
  if (!journey.some(stage => stage.total)) {
    return <p className="blend-empty">No published notes for {multiple ? 'these colognes' : 'this cologne'} yet.</p>;
  }

  return <section className="blend-story" aria-labelledby="blend-story-title">
    <header className="blend-head">
      <h2 id="blend-story-title">How it wears</h2>
      <p>A fragrance changes on skin in three stages. Here is what your blend is made of at each one.</p>
    </header>

    {summary && <p className="blend-card blend-summary"><small className="blend-eyebrow">In short</small>{summary}</p>}
    <ol className="blend-stages">{journey.map(stage =>
      <StageBlock key={stage.title} stage={stage} slots={slots} multiple={multiple} />)}</ol>

    {multiple && <section className="blend-card" aria-labelledby="blend-shared-title">
      <h3 id="blend-shared-title">Shared notes</h3>
      <p className="blend-lede">{shared.length ? 'Listed by more than one cologne. These tie the blend together.'
        : 'No notes in common. Spray each on a different spot so both stay clear.'}</p>
      {shared.length > 0 && <NoteChips notes={shared} label="Shared notes" />}
    </section>}

    {multiple && <section className="blend-card" aria-labelledby="blend-different-title">
      <h3 id="blend-different-title">Different notes</h3>
      <p className="blend-lede">Notes only one cologne brings to the blend.</p>
      <div className="blend-different">{filled.map(({ clone, slot }) => <section key={slot} aria-label={'Only in ' + clone.dupe_name}>
        <h4>Only in {clone.dupe_name}</h4>
        {adds[slot].length ? <NoteChips notes={adds[slot]} label={'Only in ' + clone.dupe_name} />
          : <p className="blend-lede">Nothing beyond the shared notes.</p>}
      </section>)}</div>
    </section>}

    {gap && <Suggestion gap={gap} slots={slots} notes={blendNotes} onAdd={onAdd} />}

    <p className="blend-method">Stages follow each brand's note pyramid; unstaged notes are placed by type. Percentages count notes, not strength.</p>
  </section>;
}

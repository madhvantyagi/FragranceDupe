import { useState } from 'react';
import type { CSSProperties } from 'react';
import type { LayerClone, blendProfile } from './layering';
import { scentMap } from './scentFamilies';

type Props = { profile: ReturnType<typeof blendProfile>; slots: (LayerClone | null)[] };
const phaseLabels = ['Opening', 'Heart', 'Base', 'Unplaced'];

export function BlendMap({ profile, slots }: Props) {
  const [mode, setMode] = useState<'stage' | 'cologne'>('stage');
  const [picked, setPicked] = useState<{ family: string; phase: number }>();
  const { groups: families, unique, shared } = scentMap(profile);
  const groups = families.map(family => ({ ...family, cells: mode === 'stage' ? family.cells : family.bottles }));
  const columns = mode === 'stage' ? phaseLabels : slots.map(slot => slot?.dupe_name ?? '');
  if (!groups.length) return <p>No published notes for these colognes.</p>;
  const validPick = picked && groups.find(group => group.name === picked.family && group.cells[picked.phase]?.length);
  const family = validPick || groups[0];
  const phase = validPick && picked ? picked.phase : family.cells.reduce((best, rows, i, cells) =>
    rows.length > cells[best].length ? i : best, 0);
  const visiblePhases = columns.flatMap((label, i) => label && (mode === 'cologne' || profile[i].rows.length) ? [i] : []);
  const largest = Math.max(...groups.flatMap(group => group.cells.map(cell => cell.length)));
  const leaders = groups.filter(group => group.mentions === groups[0].mentions);
  return <section className="scent-map" aria-labelledby="scent-map-title">
    <div className="map-heading"><div><h2 id="scent-map-title">Scent map</h2>
      <p>{unique} distinct {unique === 1 ? 'note' : 'notes'} · {shared} shared by two or more colognes</p></div>
      <div className="map-lead"><small>{leaders.length === 1 ? 'Most listed family' : 'Most listed families'}</small>
        <strong>{leaders.map(group => group.name).join(' · ')}</strong></div>
    </div>
    <div className="map-layout"><figure className="map-figure">
      <div className="map-switch" role="group" aria-label="Compare scent families">
        {(['stage', 'cologne'] as const).map(value => <button key={value} aria-pressed={mode === value}
          onClick={() => { setMode(value); setPicked(undefined); }}>By {value}</button>)}
      </div>
      <table aria-label={'Scent families by ' + mode}>
        <thead><tr><th scope="col">Family</th>{visiblePhases.map(i => <th scope="col" key={i}>{columns[i]}</th>)}</tr></thead>
        <tbody>{groups.map(group => <tr key={group.name} style={{ '--family-ink': group.color } as CSSProperties}>
          <th scope="row">{group.name}</th>
          {visiblePhases.map(i => {
            const amount = group.cells[i].length;
            return <td key={i}>{amount ? <button type="button"
              aria-label={group.name + ', ' + columns[i] + ', ' + amount + (amount === 1 ? ' note' : ' notes')}
              aria-pressed={family.name === group.name && phase === i}
              onClick={() => setPicked({ family: group.name, phase: i })}>
              <span className="map-dot" style={{ width: 17 + 18 * Math.sqrt(amount / largest) }}>{amount}</span>
            </button> : <span className="map-absent" aria-label="0 notes">·</span>}</td>;
          })}</tr>)}</tbody>
      </table>
      <figcaption>Each circle counts distinct notes. Select one to see the ingredients.</figcaption>
    </figure>
    <section className="map-detail" aria-live="polite" style={{ '--family-ink': family.color } as CSSProperties}>
      <small>{columns[phase]}</small><h3>{family.name}</h3>
      <ul key={family.name + phase}>{family.cells[phase].map(row => <li key={row.key}>
        {row.image ? <img src={row.image} loading="lazy" alt="" /> : <span className="map-no-photo" aria-hidden="true">{row.label.slice(0, 1)}</span>}
        <div><strong>{row.label}</strong>{mode === 'stage' && <span>{row.slots.map(i => slots[i]?.dupe_name).join(' · ')}</span>}</div>
      </li>)}</ul>
    </section></div>
    <p className="map-method">Family ranking counts each listed note once per cologne across all stages. The map describes note composition. Perceived strength depends on the formula and how much you apply.</p>
  </section>;
}

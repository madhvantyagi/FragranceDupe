import type { CSSProperties } from 'react';
import { brandById, money } from './catalog';
import { pricePerMl } from './domain';
import type { Product } from './types';

export function priceAxis(values: number[]) {
  const maximum = Math.max(...values, 0.01);
  const rough = maximum / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const factor = [1, 2, 2.5, 5, 10].find(n => n >= rough / magnitude) || 10;
  const step = magnitude * factor;
  const max = Math.ceil(maximum / step) * step;
  return { max, ticks: Array.from({ length: Math.round(max / step) + 1 }, (_, i) => Number((i * step).toPrecision(8))) };
}

export function PricePlot({ items, activeId, onSelect, title = 'Price per mL', compact = false }: { items: Product[]; activeId?: string; onSelect?: (id: string) => void; title?: string; compact?: boolean }) {
  const shown = items.filter(p => pricePerMl(p) != null);
  const values = shown.map(p => pricePerMl(p)!);
  const { max, ticks } = priceAxis(values);
  return <figure className={`price-plot ${compact ? 'plot-compact' : ''}`} aria-label="Price per mL comparison">
    <figcaption><strong>{title}</strong><span>USD / mL <i>·</i> Lower cost per mL</span></figcaption>
    {shown.length ? <><div className="plot-rows">{shown.map(p => {
      const value = pricePerMl(p)!;
      const selected = p.id === activeId;
      const content = <><span className="plot-label"><strong>{p.name}</strong><small>{brandById[p.brandId].name}</small></span><span className="plot-lane" aria-hidden="true"><span className="plot-grid">{ticks.map(t => <i key={t} style={{ left: `${t / max * 100}%` }} />)}</span><span className="plot-mark" data-price-value={value} style={{ width: `${value / max * 100}%` }} /></span><span className="plot-value">{money(value, 2)}</span></>;
      return onSelect ? <button key={p.id} data-brand={p.brandId} className={`plot-row ${selected ? 'is-active' : ''}`} aria-pressed={selected} aria-label={`View ${p.name} by ${brandById[p.brandId].name}, ${money(value, 2)} per mL`} onClick={() => onSelect(p.id)}>{content}</button> : <div key={p.id} data-brand={p.brandId} className={`plot-row ${selected ? 'is-active' : ''}`}>{content}</div>;
    })}</div><div className="plot-axis" aria-hidden="true"><span /><div>{ticks.map(t => <span key={t} style={{ left: `${t / max * 100}%` }}>{t.toFixed(2)}</span>)}</div><span /></div><p className="plot-footnote">Verified spray sizes. Oils and unverified sizes are excluded.</p></> : <p className="plot-empty">No size-verified spray offers in this selection.</p>}
  </figure>;
}

export function ScorePlot({ items }: { items: { id: string; label: string; value: number | null; coverage?: string }[] }) {
  return <div className="score-plot" aria-label="Personal rating comparison"><div className="score-scale" aria-hidden="true"><span /><div>{[1, 2, 3, 4, 5].map(n => <span key={n} style={{ left: `${(n - 1) / 4 * 100}%` }}>{n}</span>)}</div><span>/5</span></div>{items.map(item => <div className="score-plot-row" key={item.id}><span className="score-label">{item.label}{item.coverage && <small>{item.coverage}</small>}</span><div className="score-lane" aria-hidden="true">{[1, 2, 3, 4, 5].map(n => <i key={n} style={{ left: `${(n - 1) / 4 * 100}%` }} />)}{item.value != null && <b data-score-value={item.value} style={{ '--score-position': `${(item.value - 1) / 4 * 100}%` } as CSSProperties} />}</div><span className="score-value">{item.value != null ? item.value.toFixed(1) : 'Not rated'}</span></div>)}</div>;
}

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Stars } from './components';
import { Icon } from './Icon';

function retailerDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function RetailerReviews({ url, rating, count, kind = 'review', sellerHasNoReviews = false }: {
  url: string; rating: number | null; count: number | null; kind?: 'rating' | 'review';
  sellerHasNoReviews?: boolean;
}) {
  const countText = count == null ? null : `${count.toLocaleString('en-US')} ${kind}${count === 1 ? '' : 's'}`;
  const hasData = rating != null || count != null;
  const seller = retailerDomain(url) || 'the seller’s website';
  return <section className="dupe-fact dupe-review-fact" aria-label="Retailer rating and reviews">
    <h3>Retailer rating<sup className="claim-star" aria-hidden="true">*</sup></h3>
    <div className="dupe-rating-summary">
      {rating != null && <Stars rating={rating} precision={2} />}
      {countText && <span>{countText}</span>}
      {!hasData && <span>{sellerHasNoReviews ? 'No reviews yet at the seller' : 'Rating and review count unavailable'}</span>}
    </div>
    <a href={url} target="_blank" rel="noreferrer">
      {hasData ? `See reviews on ${seller}` : `Check ${seller} for reviews`}<Icon name="arrow-right-up-linear" size={14} />
    </a>
    {hasData && <p className="claim-note"><span className="claim-star" aria-hidden="true">*</span>Source {seller}.</p>}
  </section>;
}

type NoteIndex = { notes: Record<string, { image?: string | null }>; aliases: Record<string, string> };
let noteIndex: Promise<NoteIndex> | undefined;
const loadNoteIndex = () => noteIndex ??= import('./data/note-search.json').then(module => module.default as unknown as NoteIndex);
const noteKey = (note: string) => note.toLowerCase().replace(/\s+/g, ' ').trim();

function noteImage(index: NoteIndex, note: string) {
  const key = noteKey(note);
  return index.notes[key]?.image ?? index.notes[index.aliases[key]]?.image;
}

export function DupeNotes({ notes }: { notes: string[] }) {
  const [index, setIndex] = useState<NoteIndex | null>(null);
  useEffect(() => {
    let current = true;
    loadNoteIndex().then(loaded => { if (current) setIndex(loaded); }, () => undefined);
    return () => { current = false; };
  }, []);
  if (!notes.length) return null;
  return <section className="dupe-fact dupe-note-fact" aria-label="Fragrance notes">
    <h3>Fragrance notes</h3>
    <ul className="active-note-list">{notes.map(note => {
      const image = index ? noteImage(index, note) : undefined;
      return <li key={note} className="note-chip">
        <span className="note-chip-photo" aria-hidden="true">{image ? <picture>
          <source media="(max-width: 760px)" srcSet={image.replace(/^\/images\/notes\//, '/images/note-thumbnails/')} />
          <img src={image} alt="" width="40" height="40" loading="lazy" decoding="async" />
        </picture> : index && note.charAt(0)}</span>
        <span className="note-chip-name">{note}</span>
      </li>;
    })}</ul>
  </section>;
}

export function DupeDetail({ name, brand, reference, offer, reviews, children }: {
  name: string; brand: string; reference: string; offer: ReactNode; reviews: ReactNode; children: ReactNode;
}) {
  return <section className="active-alternative dupe-detail" aria-label="Alternative details">
    <div className="active-detail-inner">
      <div className="dupe-detail-overview">
        <div className="dupe-detail-identity">
          <p className="eyebrow">{brand}</p>
          <h2>{name}</h2>
          <p className="active-reference">{reference}</p>
          <div className="active-offer">{offer}</div>
        </div>
        {reviews}
      </div>
      {children}
    </div>
  </section>;
}

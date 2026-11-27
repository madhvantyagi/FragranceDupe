import { useEffect, useRef, useState } from 'react';
import { brandById, originalById } from './catalog';
import { averageScore, CRITERIA, EMPTY_SCORES, validateReview } from './domain';
import { useBench } from './context';
import { contributeScores, getBenchTotals, sharedOnThisBrowser } from './benchmark';
import { Bottle } from './components';
import { Icon } from './Icon';
import type { Product, Review, Scores } from './types';
import { useAuth } from './AuthGate';

export default function ReviewDialog({ product, close }: { product: Product; close: () => void }) {
  const { user } = useAuth();
  const { state, saveReview, deleteReview } = useBench();
  const existing = state.reviews[product.id];
  const [scores, setScores] = useState<Scores>(existing?.scores || { ...EMPTY_SCORES });
  const [knowsOriginal, setKnowsOriginal] = useState(existing?.scores.similarity != null);
  const [text, setText] = useState(existing?.text || '');
  const [hours, setHours] = useState(existing?.wornHours || '');
  const [error, setError] = useState('');
  const [wasShared] = useState(() => sharedOnThisBrowser(user.id, product.id));
  const [shared, setShared] = useState(wasShared);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    getBenchTotals(controller.signal).then(() => setOnline(true)).catch(() => {});
    return () => controller.abort();
  }, []);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = ref.current!; el.showModal(); const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { el.close(); document.body.style.overflow = old; }; }, []);
  const average = averageScore(scores);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const review: Review = { productId: product.id, scores: { ...scores, similarity: knowsOriginal ? scores.similarity : null }, text: text.trim(), wornHours: hours, updatedAt: new Date().toISOString() };
    if (!validateReview(review) || (knowsOriginal && scores.similarity == null)) {
      setError('Choose a score for each available criterion before saving.');
      const missing = CRITERIA.find(c => !(c.key === 'similarity' && !knowsOriginal) && scores[c.key] == null);
      if (missing) ref.current?.querySelector<HTMLInputElement>(`input[name="${missing.key}"]`)?.focus();
      return;
    }
    if (busy) return;
    setBusy(true);
    setError('');
    let saved = false;
    try {
      await saveReview(review);
      saved = true;
      if (online && (shared || wasShared)) await contributeScores(product.id, shared ? review.scores : null, user.id);
      close();
    } catch {
      setError(saved ? 'Your review was saved. Your DupeBench contribution could not be updated. Try again.'
        : 'Your review could not be saved. Your edits are still here. Try again.');
    }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    let removed = false;
    try {
      await deleteReview(product.id);
      removed = true;
      if (online && wasShared) await contributeScores(product.id, null, user.id);
      close();
    } catch {
      setError(removed ? 'Your review was deleted. DupeBench could not remove your contribution. Try again.'
        : 'Your review could not be deleted. Try again.');
    }
    finally { setBusy(false); }
  };
  return <dialog className="review-dialog" ref={ref} onCancel={e => { if (busy) e.preventDefault(); else close(); }} onClick={e => { if (!busy && e.target === e.currentTarget) close(); }} aria-labelledby="review-title">
    <div className="dialog-inner"><button className="dialog-close icon-button" disabled={busy} onClick={close} aria-label="Close review"><Icon name="close-circle-linear" size={25} /></button>
      <div className="review-dialog-top"><Bottle src={product.image} name={product.name} sizes="75px" priority /><div><h2 id="review-title">{existing ? 'Edit your review' : 'Rate this dupe'}</h2><p>{brandById[product.brandId].name} · {product.name}</p></div></div>
      <form onSubmit={submit}>
        <div className="benchmark-consent">
          <strong>DupeBench</strong>
          <p>An independent fragrance benchmark scored by people who’ve worn each dupe.</p>
          {online ? <label><input type="checkbox" checked={shared} onChange={e => setShared(e.target.checked)} />Add my rating to DupeBench. Keep my wear notes private.</label> : <small>Your scores and notes are private to your account.</small>}
        </div>
        <div className="review-intro"><span>1 = Poor · 5 = Excellent</span></div>
        <label className="original-familiarity"><input type="checkbox" checked={knowsOriginal} onChange={e => { setKnowsOriginal(e.target.checked); if (!e.target.checked) setScores(s => ({ ...s, similarity: null })); }} /><span>I have smelled the original {originalById[product.originalId].name}</span></label>
        <div className="criteria-form">{CRITERIA.map(c => <fieldset key={c.key} data-criterion={c.key} disabled={c.key === 'similarity' && !knowsOriginal}>
          <legend className="sr-only">{c.label}</legend><div className="criterion-copy"><strong>{c.label}</strong><small>{c.key === 'similarity' && !knowsOriginal ? 'Optional. Try the original before comparing.' : c.hint}</small></div>
          <div className="rating-options">{[1, 2, 3, 4, 5].map(n => <label key={n} title={`${n} out of 5`} className={scores[c.key] === n ? 'chosen' : ''}><input type="radio" name={c.key} value={n} checked={scores[c.key] === n} onChange={() => setScores(s => ({ ...s, [c.key]: n }))} aria-label={`${c.label}: ${n} out of 5`} /><span>{n}</span></label>)}</div>
        </fieldset>)}</div>
        <div className="review-extras"><label className="form-label">Wear time <span>optional</span><select value={hours} onChange={e => setHours(e.target.value)}><option value="">How long did you notice it?</option>{['Under 2 hours', '2–4 hours', '4–6 hours', '6–8 hours', '8–10 hours', 'Over 10 hours'].map(h => <option key={h}>{h}</option>)}</select></label>
          <label className="form-label">Wear notes <span>optional</span><textarea value={text} onChange={e => setText(e.target.value)} placeholder="How did the scent change as you wore it?" rows={3} maxLength={2000} /></label></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="review-submit"><div className="review-score-preview"><strong>{average ? average.score.toFixed(1) : '—'}<small>/5</small></strong><span>{average ? `${average.count} of 6 criteria rated` : 'No scores yet'}</span></div><button type="submit" disabled={busy} className="button primary">{existing ? 'Update your review' : 'Save your review'}<Icon name="arrow-right-linear" size={18} /></button></div>
        <div className="review-local-note"><Icon name="bookmark-linear" size={15} /><span>Private to your account.</span>{(existing || (online && wasShared)) && <button type="button" disabled={busy} onClick={remove}>Delete review</button>}</div>
      </form>
    </div>
  </dialog>;
}

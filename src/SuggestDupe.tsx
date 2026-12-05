import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from './auth';
import { canSearch, catalogSearchPath, useCatalog } from './catalog-api';
import type { CatalogIndex, CatalogOriginal } from './catalog-api';
import { Icon } from './Icon';
import { withRequestTimeout } from './request-timeout';
import './suggest-dupe.css';

type Selection = CatalogOriginal | 'other' | null;
type FormError = { field: 'original' | 'name' | 'url' | 'submit'; message: string };

function productUrl(value: string) {
  const input = value.trim();
  const authority = /^https?:\/\/([^/?#]+)/i.exec(input)?.[1];
  if (!authority || authority.includes('@') || /[\s\\\p{Cc}]/u.test(input)) return null;
  try {
    const url = new URL(input);
    return url.username || url.password || url.href.length > 2048 ? null : url.href;
  } catch {
    return null;
  }
}

export default function SuggestDupe() {
  const [query, setQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selection, setSelection] = useState<Selection>(null);
  const [originalName, setOriginalName] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState<FormError>();
  const [submitting, setSubmitting] = useState(false);
  const [received, setReceived] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const url = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLHeadingElement>(null);
  const pending = useRef<AbortController>(null);
  const searchPath = !selection && pickerOpen && canSearch(query) ? catalogSearchPath(query) : null;
  const { result, retry } = useCatalog<CatalogIndex>(searchPath, query.trim() ? 180 : 0);

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (received) confirmation.current?.focus();
    else if (selection === 'other') name.current?.focus();
    else if (selection) url.current?.focus();
    else if (pickerOpen) search.current?.focus();
  }, [pickerOpen, received, selection]);

  function choose(next: Selection) {
    setSelection(next);
    setPickerOpen(next === null);
    setError(undefined);
  }

  function reset() {
    choose(null);
    setQuery('');
    setOriginalName('');
    setLink('');
    setReceived(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    if (!selection) {
      setError({ field: 'original', message: 'Choose an original fragrance or select Other.' });
      search.current?.focus();
      return;
    }
    const unlistedName = originalName.trim();
    if (selection === 'other' && (!unlistedName || /\p{Cc}/u.test(unlistedName))) {
      setError({ field: 'name', message: 'Enter the name and brand of the original fragrance.' });
      name.current?.focus();
      return;
    }
    const dupeUrl = productUrl(link);
    if (!dupeUrl) {
      setError({ field: 'url', message: 'Enter a valid product link starting with https:// or http://.' });
      url.current?.focus();
      return;
    }

    const controller = new AbortController();
    pending.current = controller;
    setSubmitting(true);
    setError(undefined);
    try {
      const client = supabase;
      if (!client) throw new Error('Suggestions are unavailable.');
      const { error: saveError } = await withRequestTimeout(signal => client.from('dube_dupe_suggestions').insert({
        original_id: selection === 'other' ? null : selection.id,
        original_name: selection === 'other' ? unlistedName : null,
        dupe_url: dupeUrl,
      }).abortSignal(signal), controller.signal);
      if (controller.signal.aborted) return;
      // A previous attempt for this visitor may have saved before the connection timed out.
      if (saveError && saveError.code !== '23505') throw saveError;
      setReceived(true);
    } catch {
      if (!controller.signal.aborted) setError({ field: 'submit', message: 'We couldn’t save your suggestion. Please try again.' });
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }

  const status = result?.status;
  const originals = result?.data?.originals;

  return <section className="suggest-page" aria-labelledby="suggest-title">
    <header className="suggest-hero">
      <h1 id="suggest-title">Suggest a <em>dupe</em></h1>
      <p>Found a dupe we haven’t listed? Send us the product link for review.</p>
      <div className="suggest-still-life" aria-hidden="true">
        <img src="/images/gallery/studio/delina-480.webp" alt="" />
        <img src="/images/gallery/studio/lost-cherry-480.webp" alt="" />
      </div>
    </header>

    <div className="suggest-panel">
      {received ? <div className="suggest-confirmation">
        <span className="suggest-confirmation-icon"><Icon name="check-circle-linear" size={28} /></span>
        <h2 ref={confirmation} tabIndex={-1}>Suggestion received</h2>
        <p>Thanks for sharing your find. We’ve saved it for review.</p>
        <button className="suggest-send" type="button" onClick={reset}>Suggest another dupe <Icon name="arrow-right-linear" size={19} /></button>
      </div> : <form noValidate onSubmit={submit}>
        <fieldset className="suggest-fields" disabled={submitting} aria-label="Dupe suggestion">
          <div className="suggest-field">
            <label className="suggest-label" htmlFor={selection === 'other' ? 'suggest-original-name' : selection ? undefined : 'suggest-original-search'}>
              {selection === 'other' ? 'Original name and brand' : 'Original fragrance'}
            </label>
            {selection ? <>
              <div className="suggest-selection">
                <span>{selection === 'other' ? 'Other' : <>
                  {selection.house} {selection.name}{selection.concentration && <small>{selection.concentration}</small>}
                </>}</span>
                <button className="suggest-text-button" type="button" onClick={() => choose(null)}>Change</button>
              </div>
              {selection === 'other' && <input ref={name} id="suggest-original-name" className="suggest-input" required
                value={originalName} maxLength={160} autoComplete="off" placeholder="Enter the fragrance and its brand"
                aria-invalid={error?.field === 'name' || undefined} aria-describedby={error?.field === 'name' ? 'suggest-error' : undefined}
                onChange={event => { setOriginalName(event.target.value); setError(undefined); }} />}
            </> : <>
              <div className="suggest-input-wrap">
                <Icon name="magnifier-linear" size={19} />
                <input ref={search} id="suggest-original-search" type="search" autoComplete="off" maxLength={160}
                  value={query} placeholder="Search by fragrance or brand" onFocus={() => setPickerOpen(true)}
                  aria-invalid={error?.field === 'original' || undefined} aria-describedby={error?.field === 'original' ? 'suggest-error' : undefined}
                  onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}
                  onChange={event => { setQuery(event.target.value); setError(undefined); }} />
              </div>
              {pickerOpen && <div className="suggest-results">
                {originals?.length ? <ul aria-label="Original fragrance results">
                  {originals.map(original => <li key={original.id}>
                    <button type="button" onClick={() => choose(original)}>
                      <span><strong>{original.house}</strong> {original.name}{original.concentration && <small>{original.concentration}</small>}</span>
                      <Icon name="alt-arrow-right-linear" size={17} />
                    </button>
                  </li>)}
                </ul> : <p role="status">{!searchPath ? 'Type at least two characters.' : !status ? 'Searching the catalog…' :
                  status === 'ready' ? 'No originals match your search.' : <>The catalog is temporarily unavailable.{' '}
                    <button className="suggest-text-button" type="button" onClick={retry}>Try again</button></>}</p>}
                {result?.data?.nextOffset != null && <p>Refine your search to narrow the results.</p>}
              </div>}
              <div className="suggest-other">
                <span>Can’t find the original?</span>
                <button className="suggest-text-button" type="button" onClick={() => choose('other')}>Other</button>
              </div>
            </>}
            {(error?.field === 'original' || error?.field === 'name') && <p className="suggest-error" id="suggest-error" role="alert">{error.message}</p>}
          </div>

          <div className="suggest-field">
            <label className="suggest-label" htmlFor="suggest-url">Dupe product URL</label>
            <div className="suggest-input-wrap">
              <Icon name="link-linear" size={19} />
              <input ref={url} id="suggest-url" type="url" value={link} maxLength={2048} required
                placeholder="https://…" aria-describedby={error?.field === 'url' ? 'suggest-error suggest-url-help' : 'suggest-url-help'}
                aria-invalid={error?.field === 'url' || undefined}
                onChange={event => { setLink(event.target.value); setError(undefined); }} />
            </div>
            <p className="suggest-hint" id="suggest-url-help">Use the direct product page from the brand or retailer.</p>
            {error?.field === 'url' && <p className="suggest-error" id="suggest-error" role="alert">{error.message}</p>}
          </div>

          {error?.field === 'submit' && <p className="suggest-error" role="alert">{error.message}</p>}
          <button className="suggest-send" type="submit">{submitting ? 'Sending…' : 'Send suggestion'} <Icon name="arrow-right-linear" size={19} /></button>
          {submitting && <span className="sr-only" role="status">Sending suggestion</span>}
        </fieldset>
      </form>}
    </div>
  </section>;
}

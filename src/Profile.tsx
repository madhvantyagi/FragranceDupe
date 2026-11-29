import type { User } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import AnalyticsPreference from './AnalyticsPreference';
import { supabase as client } from './auth';
import { useAuth } from './AuthGate';
import { Link } from './components';
import FragranceCollection from './FragranceCollection';
import { Icon } from './Icon';
import type { CollectionShelf } from './types';
import './profile.css';

export default function Profile({ initialShelf }: { initialShelf: CollectionShelf }) {
  const { user, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function leave() {
    setBusy(true);
    setError('');
    try {
      await signOut();
    } catch {
      setError('Could not sign out. Please try again.');
      setBusy(false);
    }
  }

  return <div className="container profile-page">
    <header className="profile-masthead">
      <div className="profile-masthead-copy">
        <h1>Your profile</h1>
        <p>Keep the fragrances you wear and the ones you want to try in one place.</p>
      </div>
      <div className="profile-masthead-art" aria-hidden="true">
        <div><img src="/images/catalog/c722adb6ed21592f6f271197.webp" alt="" width="320" height="320" /></div>
        <div><img src="/images/catalog/ddc8f53fb72441c2d0ec7ce1.webp" alt="" width="320" height="320" /></div>
        <div><img src="/images/catalog/4365cdf4500747ffeb92bd76.webp" alt="" width="320" height="320" /></div>
      </div>
    </header>
    <div className="profile-layout">
      <FragranceCollection initialShelf={initialShelf} />
      <aside className="profile-account" aria-labelledby="profile-account-heading">
        <h2 id="profile-account-heading">{user.is_anonymous ? 'Guest profile' : 'Account settings'}</h2>
        {user.email && <p className="profile-email">{user.email}</p>}
        {user.is_anonymous && <p className="profile-email">
          Your reviews and saved fragrances are linked to this browser. Use the same browser and keep its site data to return to them.
        </p>}
        <ProfileDetails key={user.id} user={user} />
        <div className="profile-account-links">
          <Link to="/my-bench" className="text-link">Saved dupes and reviews <Icon name="arrow-right-up-linear" size={16} /></Link>
          {!user.is_anonymous && <button type="button" className="text-link" onClick={leave} disabled={busy}>{busy ? 'Signing out…' : 'Sign out'}</button>}
        </div>
        {error && <p role="alert">{error}</p>}
        <AnalyticsPreference />
      </aside>
    </div>
  </div>;
}

function ProfileDetails({ user }: { user: User }) {
  const [name, setName] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading');
  const [saved, setSaved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { id } = user;
  const accountName = user.user_metadata.full_name;

  useEffect(() => {
    if (!client) return;
    const table = client.from('dube_profiles');
    const controller = new AbortController();
    async function load() {
      try {
        const preferred = typeof accountName === 'string' ? accountName.trim() : '';
        const displayName = Array.from(preferred || 'Fragrance fan').slice(0, 80).join('').trim();
        const created = await table.upsert({ user_id: id, display_name: displayName }, {
          onConflict: 'user_id', ignoreDuplicates: true,
        }).abortSignal(controller.signal);
        if (created.error) throw created.error;
        const found = await table.select('display_name').eq('user_id', id).abortSignal(controller.signal).single();
        if (found.error) throw found.error;
        if (!controller.signal.aborted) {
          setName(found.data.display_name);
          setStatus('ready');
        }
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      }
    }
    void load();
    return () => controller.abort();
  }, [id, accountName, attempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = name.trim();
    if (!client || !next || status !== 'ready') return;
    setSaved(false);
    setStatus('saving');
    try {
      const { error } = await client.from('dube_profiles').update({ display_name: next })
        .eq('user_id', id).select('display_name').single();
      if (error) throw error;
      setName(next);
      setStatus('ready');
      setSaved(true);
    } catch {
      setStatus('error');
    }
  }

  if (status === 'loading') return <p role="status">Loading your profile…</p>;
  if (status === 'error') return <p role="alert">The profile could not be loaded or saved.{' '}
    <button className="text-link" onClick={() => { setStatus('loading'); setAttempt(n => n + 1); }}>Try again</button>
  </p>;
  return <form className="profile-form" onSubmit={save}>
    <label>Display name<input required name="displayName" autoComplete="name" maxLength={80}
      value={name} onChange={event => { setName(event.target.value); setSaved(false); }} /></label>
    <button className="button outline" disabled={status === 'saving' || !name.trim()}>
      {status === 'saving' ? 'Saving…' : 'Save profile'}
    </button>
    {saved && <p role="status">Profile saved.</p>}
  </form>;
}

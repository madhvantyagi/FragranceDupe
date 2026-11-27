import { createContext, lazy, Suspense, useContext, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { completeCallback, GoogleUnavailableError, signInWithGoogle, supabase } from './auth';
import AnalyticsPreference from './AnalyticsPreference';
import { setAnalyticsMember } from './analytics';

type Auth = { user: User; signOut: () => Promise<void> };
const AuthContext = createContext<Auth | null>(null);
export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside AuthGate.');
  return auth;
}

const App = lazy(() => import('./App'));

async function signOut() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

/** Renders the site only for signed-in visitors; everyone else sees the login page. */
export default function AuthGate() {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<'checking' | 'signed-out' | 'signed-in' | 'verification-error'>(supabase ? 'checking' : 'signed-out');
  const [error, setError] = useState(supabase ? '' : 'Sign-in isn’t configured for this environment.');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    const auth = supabase.auth;
    let current = true;
    let revision = 0;
    async function verify(expectedUserId: string, token: string, request: number) {
      try {
        const verified = await auth.getUser();
        if (!current || request !== revision) return;
        if (verified.error || !verified.data.user || verified.data.user.id !== expectedUserId) {
          setAnalyticsMember(null);
          setUser(null);
          setStatus('verification-error');
          return;
        }
        setAnalyticsMember({ id: expectedUserId, token });
        setUser(verified.data.user);
        setStatus('signed-in');
      } catch {
        if (current && request === revision) { setAnalyticsMember(null); setUser(null); setStatus('verification-error'); }
      }
    }
    const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
      if (!current || event === 'INITIAL_SESSION') return;
      const request = ++revision;
      setUser(null);
      if (event === 'SIGNED_OUT' || !session) { setAnalyticsMember(null); setStatus('signed-out'); }
      else {
        setStatus('checking');
        // Defer auth calls until the auth-state callback releases its internal lock.
        setTimeout(() => { if (current && request === revision) void verify(session.user.id, session.access_token, request); }, 0);
      }
    });
    (async () => {
      const request = ++revision;
      setStatus('checking');
      try {
        await completeCallback();
      } catch {
        if (current) setError('Google sign-in couldn’t be completed. Please try again.');
      }
      try {
        const { data, error: sessionError } = await auth.getSession();
        if (sessionError) throw sessionError;
        if (!current || request !== revision) return;
        if (!data.session) { setAnalyticsMember(null); setStatus('signed-out'); return; }
        await verify(data.session.user.id, data.session.access_token, request);
      } catch {
        if (current && request === revision) { setAnalyticsMember(null); setUser(null); setStatus('verification-error'); }
      }
    })();
    return () => { current = false; subscription.unsubscribe(); };
  }, [attempt]);

  if (status === 'checking') return <Splash />;
  if (status === 'verification-error') return <div className="auth-splash"><div className="login-card">
    <p role="alert">We couldn’t verify your sign-in. Please check your connection and try again.</p>
    <button type="button" className="button outline" onClick={() => setAttempt(value => value + 1)}>Try again</button>
    <button type="button" className="text-link" onClick={() => void signOut().then(() => setStatus('signed-out')).catch(() => {})}>Sign out</button>
  </div></div>;
  if (status === 'signed-out' || !user) return <LoginPage initialError={error} />;
  return <AuthContext.Provider value={{ user, signOut }}>
    <Suspense fallback={<Splash />}><App key={user.id} /></Suspense>
  </AuthContext.Provider>;
}

function Splash() {
  return <div className="auth-splash" role="status" aria-label="Loading DupeFragrance">
    <p className="login-wordmark" aria-hidden="true">DupeFragrance</p>
  </div>;
}

const showcaseOriginals = [
  { id: 'lost-cherry', house: 'Tom Ford', name: 'Lost Cherry', image: '/images/catalog/c722adb6ed21592f6f271197.webp' },
  { id: 'baccarat-rouge-540', house: 'Maison Francis Kurkdjian', name: 'Baccarat Rouge 540', image: '/images/catalog/ddc8f53fb72441c2d0ec7ce1.webp' },
  { id: 'tobacco-vanille', house: 'Tom Ford', name: 'Tobacco Vanille', image: '/images/catalog/4365cdf4500747ffeb92bd76.webp' },
];

function LoginPage({ initialError }: { initialError: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);

  async function start() {
    setBusy(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (problem) {
      setError(problem instanceof GoogleUnavailableError
        ? 'Google sign-in is currently unavailable.'
        : 'Google sign-in couldn’t start. Please try again.');
      setBusy(false);
    }
  }

  return <div className="login-page">
    <aside className="login-art">
      <p className="login-wordmark">DupeFragrance</p>
      <h1>Find your favorite fragrance dupe.</h1>
      <ul className="login-bottles" aria-label="Featured originals">
        {showcaseOriginals.map(({ id, house, name, image }) => <li key={id}>
          <span className="login-arch"><img src={image} alt={`${house} ${name}`} width="320" height="320" decoding="async" /></span>
          <small>{house}</small>
          <strong>{name}</strong>
        </li>)}
      </ul>
    </aside>
    <main className="login-panel">
      <div className="login-card">
        <p className="login-eyebrow">Members only</p>
        <h2>Sign in to continue</h2>
        <p className="login-lede">Compare dupes across brands, search by note, and keep your saved fragrances and reviews.</p>
        <button type="button" className="login-google" onClick={start} disabled={busy}>
          <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.9-.4-4.3H24v8.2h11a9.4 9.4 0 0 1-4.1 6.2v5.2h6.7c3.9-3.6 6-8.8 6-15.3Z"/>
            <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.6-5l-6.7-5.2a12.3 12.3 0 0 1-18.3-6.4H5.7v5.4A20 20 0 0 0 24 44Z"/>
            <path fill="#FBBC05" d="M12.6 27.4a12 12 0 0 1 0-6.8v-5.4H5.7a20 20 0 0 0 0 17.6l6.9-5.4Z"/>
            <path fill="#EA4335" d="M24 12c3 0 5.6 1 7.6 2.9l5.7-5.7A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.7 15.2l6.9 5.4A12 12 0 0 1 24 12Z"/>
          </svg>
          {busy ? 'Opening Google…' : 'Continue with Google'}
        </button>
        {error && <p className="login-error" role="alert">{error}</p>}
        <p className="login-fine">We use your Google name and email only to create your DupeFragrance profile.</p>
        <AnalyticsPreference />
      </div>
    </main>
  </div>;
}

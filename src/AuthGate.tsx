import { createContext, lazy, Suspense, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getOrStartVisitorSession, supabase } from './auth';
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

export default function AuthGate() {
  const [user, setUser] = useState<User | null>(null);
  const [failed, setFailed] = useState(!supabase);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    const auth = supabase.auth;
    let current = true;
    let revision = 0;
    let verifiedUserId: string | undefined;
    let verifiedToken: string | undefined;

    function fail(request: number) {
      if (!current || request !== revision) return;
      verifiedUserId = undefined;
      verifiedToken = undefined;
      setAnalyticsMember(null);
      setUser(null);
      setFailed(true);
    }

    async function verify(session: Session, request: number) {
      try {
        const { user: expected, access_token: token } = session;
        const { data, error } = await auth.getUser(token);
        if (!current || request !== revision) return;
        if (error || data.user?.id !== expected.id) {
          fail(request);
          return;
        }
        verifiedUserId = expected.id;
        verifiedToken = token;
        setAnalyticsMember(data.user.is_anonymous ? null : { id: expected.id, token });
        setUser(data.user);
        setFailed(false);
      } catch {
        fail(request);
      }
    }

    async function start(request: number) {
      try {
        const session = await getOrStartVisitorSession();
        if (current && request === revision) await verify(session, request);
      } catch {
        fail(request);
      }
    }

    if (window.location.pathname === '/auth/callback') window.history.replaceState(null, '', '/#/');

    const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
      if (!current || event === 'INITIAL_SESSION' || (session && session.access_token === verifiedToken)) return;
      if (!session || session.user.id !== verifiedUserId) {
        verifiedUserId = undefined;
        verifiedToken = undefined;
        setAnalyticsMember(null);
        setUser(null);
      }
      setFailed(false);
      const request = ++revision;
      // Supabase holds its Auth lock inside this callback.
      setTimeout(() => {
        if (!current || request !== revision) return;
        if (session) void verify(session, request);
        else void start(request);
      }, 0);
    });
    setFailed(false);
    void start(++revision);
    return () => { current = false; subscription.unsubscribe(); };
  }, [attempt]);

  if (failed) return <div className="auth-splash"><div className="login-card">
    <p role="alert">We couldn’t open your visitor session. Please try again.</p>
    <button type="button" className="button outline" onClick={() => setAttempt(value => value + 1)}>Try again</button>
  </div></div>;
  if (!user) return <Splash />;
  return <AuthContext.Provider value={{ user, signOut }}>
    <Suspense fallback={<Splash />}><App key={user.id} /></Suspense>
  </AuthContext.Provider>;
}

function Splash() {
  return <div className="auth-splash" role="status" aria-label="Loading DupeFragrance">
    <p className="login-wordmark" aria-hidden="true">DupeFragrance</p>
  </div>;
}

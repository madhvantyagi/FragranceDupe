/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';
import type { Session } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabase = url === 'https://wrqxbjfcsosggliphnze.supabase.co' && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key ?? '')
  ? createClient(url, key, { auth: { flowType: 'pkce', detectSessionInUrl: false, storageKey: 'dube-auth' } })
  : null;

/** Obtain the current token for an API that performs its own verification. */
export async function getAccessToken(): Promise<string> {
  if (!supabase) throw new Error('Visitor sessions are unavailable.');
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('A visitor session is required.');
  return data.session.access_token;
}

let pendingSession: Promise<Session> | undefined;

export function getOrStartVisitorSession(): Promise<Session> {
  if (pendingSession) return pendingSession;
  if (!supabase) return Promise.reject(new Error('Visitor sessions are unavailable.'));
  const auth = supabase.auth;

  async function checkOrStart() {
    const existing = await auth.getSession();
    if (existing.error) throw existing.error;
    if (existing.data.session) return existing.data.session;

    const guest = await auth.signInAnonymously();
    if (guest.error) throw guest.error;
    if (!guest.data.session) throw new Error('Supabase did not return a guest session.');
    return guest.data.session;
  }

  // This lock is separate from Supabase's own Auth lock. Check for a session
  // inside it so two fresh tabs can reuse the first tab's guest account.
  const start = async () => navigator.locks
    ? navigator.locks.request('dube-visitor-session', checkOrStart)
    : checkOrStart();
  const request = start().finally(() => { pendingSession = undefined; });
  pendingSession = request;
  return request;
}

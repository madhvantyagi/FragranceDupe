/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';
import { recordAnalyticsLogin } from './analytics';

export const CALLBACK_PATH = '/auth/callback';
const RETURN_KEY = 'dube-return-to';
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabase = url === 'https://wrqxbjfcsosggliphnze.supabase.co' && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key ?? '')
  ? createClient(url, key, { auth: { flowType: 'pkce', detectSessionInUrl: false, storageKey: 'dube-auth' } })
  : null;

export class GoogleUnavailableError extends Error {}

/** Obtain the current token for an API that performs its own verification. */
export async function getAccessToken(): Promise<string> {
  if (!supabase) throw new Error('Sign-in is unavailable.');
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('Sign-in is required.');
  return data.session.access_token;
}

function rememberReturnPath() {
  try {
    const hash = window.location.hash;
    if (/^#\/\S*$/.test(hash) && hash !== '#/') window.sessionStorage.setItem(RETURN_KEY, hash);
  } catch { /* Returning to the home page is an acceptable fallback. */ }
}

function takeReturnPath() {
  try {
    const saved = window.sessionStorage.getItem(RETURN_KEY);
    window.sessionStorage.removeItem(RETURN_KEY);
    if (saved && /^#\/\S*$/.test(saved)) return '/' + saved;
  } catch { /* Fall through to the home page. */ }
  return '/#/';
}

let callbackExchange: Promise<void> | undefined;
/** Exchanges the PKCE code from Google's redirect for a session, then restores the page the visitor wanted. */
export function completeCallback() {
  if (callbackExchange) return callbackExchange;
  if (window.location.pathname !== CALLBACK_PATH || !supabase) return Promise.resolve();
  const auth = supabase.auth;
  const code = new URLSearchParams(window.location.search).get('code');
  callbackExchange = (async () => {
    let login;
    try {
      if (!code) throw new Error('Missing sign-in code.');
      const { data, error } = await auth.exchangeCodeForSession(code);
      if (error) throw error;
      if (data.session && data.user) login = { id: data.user.id, token: data.session.access_token };
    } finally {
      window.history.replaceState(null, '', takeReturnPath());
    }
    if (login) recordAnalyticsLogin(login);
  })();
  return callbackExchange;
}

export async function signInWithGoogle() {
  if (!supabase) throw new GoogleUnavailableError();
  const settings = await fetch(url + '/auth/v1/settings', { headers: { apikey: key }, signal: AbortSignal.timeout(5000) });
  if (!settings.ok) throw new Error('Auth settings unavailable.');
  const { external } = await settings.json();
  if (external?.google === false) throw new GoogleUnavailableError();
  rememberReturnPath();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: new URL(CALLBACK_PATH, window.location.origin).href },
  });
  if (error) throw error;
}

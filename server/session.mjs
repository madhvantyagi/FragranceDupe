import { createHash } from 'node:crypto';

const PROJECT = 'https://wrqxbjfcsosggliphnze.supabase.co';
const MAX_TOKEN = 6144;

function configuredKey() {
  return process.env.DUBE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
}

function validKey(key) {
  return typeof key === 'string' && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
}

export function requireSessionConfiguration() {
  if (!validKey(configuredKey())) throw new Error('DUBE_SUPABASE_PUBLISHABLE_KEY must be a valid Supabase publishable key.');
}

export function bearerToken(value) {
  if (typeof value !== 'string' || value.length > MAX_TOKEN + 7) return null;
  return /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(value)?.[1] ?? null;
}

// Supabase Auth validates the signature and user; decoded claims only reject obviously invalid requests
// and bound the lifetime of a positive cache entry, never establish identity on their own.
export function createSessionVerifier({ key = configuredKey(), allowGuest = false,
  fetchAuth = fetch, now = Date.now, burst = 20, rate = 10 } = {}) {
  const cache = new Map();
  const inflight = new Map();
  let remaining = burst;
  let updated = now();
  return async token => {
    let claims;
    try {
      if (!bearerToken(`Bearer ${token}`)) return 'invalid';
      claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    } catch { return 'invalid'; }
    const time = now();
    if (!claims || typeof claims !== 'object' || Array.isArray(claims)
      || claims.iss !== `${PROJECT}/auth/v1` || claims.role !== 'authenticated'
      || !(claims.aud === 'authenticated' || (Array.isArray(claims.aud) && claims.aud.includes('authenticated')))
      || typeof claims.sub !== 'string' || !claims.sub || typeof claims.session_id !== 'string' || !claims.session_id
      || !Number.isFinite(claims.exp) || claims.exp * 1000 <= time) return 'invalid';
    if (!validKey(key)) return 'unavailable';
    const hash = createHash('sha256').update(token).digest('hex');
    const cachedUntil = cache.get(hash);
    if (cachedUntil > time) return 'ok';
    if (cachedUntil) cache.delete(hash);
    const existing = inflight.get(hash);
    if (existing) {
      if (existing.waiters >= 32) return 'unavailable';
      existing.waiters++;
      return existing.work;
    }
    if (inflight.size >= 8) return 'unavailable';
    remaining = Math.min(burst, remaining + Math.max(0, time - updated) * rate / 1000);
    updated = time;
    if (remaining < 1) return 'unavailable';
    remaining--;
    const entry = { waiters: 1 };
    entry.work = (async () => {
      try {
        const response = await fetchAuth(`${PROJECT}/auth/v1/user`, {
          headers: { apikey: key, authorization: `Bearer ${token}`, accept: 'application/json' },
          redirect: 'error', signal: AbortSignal.timeout(2500),
        });
        if ([400, 401, 403].includes(response.status)) { await response.body?.cancel(); return 'invalid'; }
        if (!response.ok || !response.body) { await response.body?.cancel(); return 'unavailable'; }
        const reader = response.body.getReader();
        const parts = [];
        let size = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 65536) { await reader.cancel(); return 'unavailable'; }
          parts.push(value);
        }
        const user = JSON.parse(Buffer.concat(parts).toString('utf8'));
        const googleIdentity = Array.isArray(user?.identities) && user.identities.some(identity =>
          identity?.provider === 'google' && identity.user_id === claims.sub);
        const identified = user?.is_anonymous === false || claims.is_anonymous === false || googleIdentity;
        const guestClaim = claims.is_anonymous === true;
        const guestUser = user?.is_anonymous === true;
        const validIdentity = guestClaim || guestUser ? allowGuest && guestClaim && guestUser : identified;
        if (user?.id !== claims.sub || !validIdentity || claims.exp * 1000 <= now()) return 'invalid';
        cache.set(hash, Math.min(claims.exp * 1000, now() + 15_000));
        while (cache.size > 512) cache.delete(cache.keys().next().value);
        return 'ok';
      } catch { return 'unavailable'; }
    })().finally(() => inflight.delete(hash));
    inflight.set(hash, entry);
    return entry.work;
  };
}

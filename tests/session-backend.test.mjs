import { spawnSync } from 'node:child_process';
import { expect, it, vi } from 'vitest';
import { createSessionVerifier } from '../server/session.mjs';

const key = 'sb_publishable_test';
const claims = {
  iss: 'https://wrqxbjfcsosggliphnze.supabase.co/auth/v1', aud: 'authenticated', role: 'authenticated',
  sub: 'user-1', session_id: 'session-1', exp: 1010,
};
const jwt = value => `aaa.${Buffer.from(JSON.stringify(value)).toString('base64url')}.ccc`;

it('validates with the project Auth server and never caches beyond token expiration', async () => {
  let time = 1_000_000;
  const fetchAuth = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'user-1', is_anonymous: false })));
  const verify = createSessionVerifier({ key, fetchAuth, now: () => time });
  expect(await verify(jwt(claims))).toBe('ok');
  expect(await verify(jwt(claims))).toBe('ok');
  expect(fetchAuth).toHaveBeenCalledTimes(1);
  time = 1_010_000;
  expect(await verify(jwt(claims))).toBe('invalid');
  expect(fetchAuth).toHaveBeenCalledTimes(1);
});

it('rejects invalid sessions and fails closed when Auth is unavailable', async () => {
  const fetchAuth = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 401 }))
    .mockRejectedValueOnce(new Error('offline'));
  const verify = createSessionVerifier({ key, fetchAuth, now: () => 1_000_000 });
  expect(await verify('not-a-token')).toBe('invalid');
  expect(await verify(jwt({ ...claims, exp: 999 }))).toBe('invalid');
  expect(fetchAuth).not.toHaveBeenCalled();
  expect(await verify(jwt(claims))).toBe('invalid');
  expect(await verify(jwt(claims))).toBe('unavailable');
  expect(await createSessionVerifier({ key: null, now: () => 1_000_000 })(jwt(claims))).toBe('unavailable');
});

it('does not accept an anonymous or mismatched user from Auth', async () => {
  const fetchAuth = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ id: 'user-1', is_anonymous: true })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'other', is_anonymous: false })));
  const verify = createSessionVerifier({ key, fetchAuth, now: () => 1_000_000 });
  expect(await verify(jwt(claims))).toBe('invalid');
  expect(await verify(jwt(claims))).toBe('invalid');
});

it('allows verified guests for the local catalog without treating them as analytics members', async () => {
  const fetchAuth = vi.fn(async () => Response.json({ id: 'user-1', is_anonymous: true }));
  const options = { key, fetchAuth, now: () => 1_000_000 };
  const guest = jwt({ ...claims, is_anonymous: true });
  expect(await createSessionVerifier(options)(guest)).toBe('invalid');
  const verify = createSessionVerifier({ ...options, allowGuest: true });
  expect(await verify(guest)).toBe('ok');
  expect(await verify(jwt(claims))).toBe('invalid');
  expect(await verify(jwt({ ...claims, sub: 'other', is_anonymous: true }))).toBe('invalid');
});

it('rejects malformed claims without contacting Auth', async () => {
  const fetchAuth = vi.fn();
  const verify = createSessionVerifier({ key, fetchAuth, now: () => 1_000_000 });
  expect(await verify(jwt(null))).toBe('invalid');
  expect(await verify(jwt([]))).toBe('invalid');
  expect(fetchAuth).not.toHaveBeenCalled();
});

it('limits distinct Auth cache misses and refills the budget over time', async () => {
  let time = 1_000_000;
  const fetchAuth = vi.fn(async () => new Response(JSON.stringify({ id: 'user-1', is_anonymous: false })));
  const verify = createSessionVerifier({ key, fetchAuth, now: () => time, burst: 2, rate: 1 });
  expect(await verify(jwt({ ...claims, jti: '1' }))).toBe('ok');
  expect(await verify(jwt({ ...claims, jti: '2' }))).toBe('ok');
  expect(await verify(jwt({ ...claims, jti: '3' }))).toBe('unavailable');
  expect(fetchAuth).toHaveBeenCalledTimes(2);
  time += 1000;
  expect(await verify(jwt({ ...claims, jti: '3' }))).toBe('ok');
});

it.each([
  ['verified non-anonymous claim', { is_anonymous: false }, { id: 'user-1' }, 'ok'],
  ['Google identity bound to the user', {}, { id: 'user-1', identities: [{ provider: 'google', user_id: 'user-1' }] }, 'ok'],
  ['ambiguous older response', {}, { id: 'user-1' }, 'invalid'],
  ['identity belonging to another user', {}, { id: 'user-1', identities: [{ provider: 'google', user_id: 'other' }] }, 'invalid'],
  ['explicit anonymous user', { is_anonymous: false }, { id: 'user-1', is_anonymous: true }, 'invalid'],
  ['explicit anonymous token', { is_anonymous: true }, { id: 'user-1', is_anonymous: false }, 'invalid'],
])('handles %s without granting ambiguous identities', async (_label, extraClaims, user, result) => {
  const fetchAuth = vi.fn(async () => new Response(JSON.stringify(user)));
  const verify = createSessionVerifier({ key, fetchAuth, now: () => 1_000_000 });
  expect(await verify(jwt({ ...claims, ...extraClaims }))).toBe(result);
});

it.each(['', 'bad-key'])('fails production startup clearly with a missing or invalid publishable key', value => {
  const env = { ...process.env, NODE_ENV: 'production', DUBE_SUPABASE_PUBLISHABLE_KEY: value,
    VITE_SUPABASE_PUBLISHABLE_KEY: '', DUBE_DATABASE_URL: '' };
  const result = spawnSync(process.execPath, ['server/index.mjs'], { env, encoding: 'utf8', timeout: 5000 });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain('DUBE_SUPABASE_PUBLISHABLE_KEY');
});

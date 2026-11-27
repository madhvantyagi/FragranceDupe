// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const fake = vi.hoisted(() => ({
  onChange: undefined as undefined | ((event: string, session: unknown) => void),
  getOrStart: vi.fn(), getUser: vi.fn(), signOut: vi.fn(),
}));
vi.mock('../src/auth', () => ({
  supabase: { auth: { onAuthStateChange: (fn: typeof fake.onChange) => { fake.onChange = fn; return { data: { subscription: { unsubscribe() {} } } }; }, getUser: fake.getUser, signOut: fake.signOut } },
  getOrStartVisitorSession: fake.getOrStart,
}));
vi.mock('../src/App', () => ({ default: () => <div>Member content {useAuth().user.id}</div> }));
import AuthGate, { useAuth } from '../src/AuthGate';

beforeEach(() => {
  fake.getOrStart.mockReset().mockResolvedValue({ user: { id: 'a' }, access_token: 'token-a' });
  fake.getUser.mockReset();
  fake.signOut.mockReset().mockResolvedValue({ error: null });
});
afterEach(cleanup);

it('does not mount member content until Supabase verifies the session', async () => {
  let finish!: (value: unknown) => void;
  fake.getUser.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  render(<AuthGate />);
  await waitFor(() => expect(fake.getUser).toHaveBeenCalled());
  expect(screen.queryByText(/Member content/)).toBeNull();
  await act(async () => finish({ data: { user: { id: 'a' } }, error: null }));
  expect(await screen.findByText('Member content a')).toBeTruthy();
});

it('fails closed during verification outages and offers a successful retry', async () => {
  fake.getUser.mockResolvedValueOnce({ data: { user: null }, error: { status: 503 } })
    .mockResolvedValueOnce({ data: { user: { id: 'a' } }, error: null });
  render(<AuthGate />);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText(/Member content/)).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: /try again/i }));
  expect(await screen.findByText('Member content a')).toBeTruthy();
});

it('discards an old verification when the user signs out', async () => {
  let finish!: (value: unknown) => void;
  fake.getOrStart.mockResolvedValueOnce({ user: { id: 'a' }, access_token: 'token-a' })
    .mockResolvedValueOnce({ user: { id: 'guest' }, access_token: 'guest-token' });
  fake.getUser.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ data: { user: { id: 'guest', is_anonymous: true } }, error: null });
  render(<AuthGate />);
  await waitFor(() => expect(fake.getUser).toHaveBeenCalled());
  act(() => fake.onChange?.('SIGNED_OUT', null));
  await act(async () => finish({ data: { user: { id: 'a' } }, error: null }));
  expect(screen.queryByText('Member content a')).toBeNull();
  expect(await screen.findByText('Member content guest')).toBeTruthy();
});

it('unmounts the previous account while verifying a switch to another account', async () => {
  let finish!: (value: unknown) => void;
  fake.getUser.mockResolvedValueOnce({ data: { user: { id: 'a' } }, error: null })
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  render(<AuthGate />);
  expect(await screen.findByText('Member content a')).toBeTruthy();
  act(() => fake.onChange?.('SIGNED_IN', { user: { id: 'b' }, access_token: 'token-b' }));
  expect(screen.queryByText(/Member content/)).toBeNull();
  await waitFor(() => expect(fake.getUser).toHaveBeenCalledTimes(2));
  await act(async () => finish({ data: { user: { id: 'b' } }, error: null }));
  expect(await screen.findByText('Member content b')).toBeTruthy();
});

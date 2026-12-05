// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';

const { insert, from, useCatalog } = vi.hoisted(() => ({ insert: vi.fn(), from: vi.fn(), useCatalog: vi.fn() }));
vi.mock('../src/auth', () => ({ supabase: { from } }));
vi.mock('../src/AuthGate', () => ({ useAuth: () => ({ user: {} }) }));
vi.mock('../src/useAccountBench', () => ({ useAccountBench: () => ({ state: { compare: [], saved: [] } }) }));
vi.mock('../src/catalog-api', async importOriginal => ({
  ...await importOriginal<typeof import('../src/catalog-api')>(), useCatalog,
}));

afterEach(() => { cleanup(); from.mockReset(); insert.mockReset(); useCatalog.mockReset(); });

function openSuggestionPage() {
  window.history.replaceState(null, '', '/#/suggest-a-dupe');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  from.mockReturnValue({ insert });
  insert.mockReturnValue({ abortSignal: vi.fn().mockResolvedValue({ error: null }) });
  useCatalog.mockImplementation((path: string | null) => ({
    result: path ? { status: 'ready', data: { originals: [
      { id: 'dior-sauvage-edp', house: 'Dior', name: 'Sauvage', concentration: 'Eau de Parfum' },
    ], nextOffset: null } } : undefined,
    retry: vi.fn(),
  }));
  render(<App />);
  return userEvent.setup();
}

it('submits a catalog selection from the navigation page', async () => {
  const user = openSuggestionPage();
  expect(screen.getByRole('link', { name: 'Suggest a Dupe' }).getAttribute('aria-current')).toBe('page');
  const search = await screen.findByRole('searchbox', { name: 'Original fragrance' });
  await user.type(search, 'Sauvage');
  expect(useCatalog.mock.calls.some(([path]) => path?.includes('q=Sauvage'))).toBe(true);
  await user.click(await screen.findByRole('button', { name: /Dior.*Sauvage.*Eau de Parfum/ }));
  await user.type(screen.getByRole('textbox', { name: 'Dupe product URL' }), 'https://shop.example.com/products/dupe?size=50');
  await user.click(screen.getByRole('button', { name: 'Send suggestion' }));
  expect(await screen.findByRole('heading', { name: 'Suggestion received' })).toBeTruthy();
  expect(from).toHaveBeenCalledWith('dube_dupe_suggestions');
  expect(insert).toHaveBeenCalledExactlyOnceWith({
    original_id: 'dior-sauvage-edp', original_name: null, dupe_url: 'https://shop.example.com/products/dupe?size=50',
  });
});

it('validates Other and preserves the form for a failed submission', async () => {
  const user = openSuggestionPage();
  const abortSignal = vi.fn().mockResolvedValueOnce({ error: { code: '08006' } }).mockResolvedValueOnce({ error: null });
  insert.mockReturnValue({ abortSignal });
  await user.click(await screen.findByRole('button', { name: 'Other' }));
  const name = screen.getByRole('textbox', { name: 'Original name and brand' });
  const url = screen.getByRole('textbox', { name: 'Dupe product URL' });
  const send = screen.getByRole('button', { name: 'Send suggestion' });
  await user.click(send);
  expect(await screen.findByText('Enter the name and brand of the original fragrance.')).toBeTruthy();
  await user.type(name, '  Unlisted by Example  ');
  await user.type(url, 'javascript:alert(1)');
  await user.click(send);
  expect(await screen.findByText(/Enter a valid product link/)).toBeTruthy();
  expect(insert).not.toHaveBeenCalled();
  await user.clear(url);
  await user.type(url, 'https://shop.example.com/unlisted');
  await user.click(send);
  expect(await screen.findByRole('alert')).toBeTruthy();
  await waitFor(() => expect(send.hasAttribute('disabled')).toBe(false));
  expect((name as HTMLInputElement).value).toContain('Unlisted by Example');
  expect((url as HTMLInputElement).value).toBe('https://shop.example.com/unlisted');
  await user.click(send);
  expect(await screen.findByRole('heading', { name: 'Suggestion received' })).toBeTruthy();
  expect(insert).toHaveBeenLastCalledWith({ original_id: null, original_name: 'Unlisted by Example', dupe_url: 'https://shop.example.com/unlisted' });
});

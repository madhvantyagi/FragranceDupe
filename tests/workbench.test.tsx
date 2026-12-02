// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AlternativeExplorer, OriginalStudioPage } from '../src/Workbench';
import { BenchContext } from '../src/context';
import { EMPTY_BENCH } from '../src/domain';
import { forOriginal, originalById } from '../src/catalog';

afterEach(cleanup);
function setup() {
  const compare = vi.fn();
  render(<BenchContext.Provider value={{state:EMPTY_BENCH,status:'ready',setBottleSize:vi.fn(),setComparisonBottle:vi.fn(),saved:vi.fn(),setCollection:vi.fn(),compare,clearCompare:vi.fn(),rate:vi.fn(),saveReview:vi.fn(),deleteReview:vi.fn(),notify:vi.fn()}}><AlternativeExplorer original={originalById.aventus} items={forOriginal('aventus')} /></BenchContext.Provider>);
  return { compare };
}
it('updates details in place when another alternative is selected', async () => {
  const user = userEvent.setup(); setup();
  expect(within(screen.getByRole('region', { name: 'Alternative details' })).getByText('Musky Oakmoss')).toBeTruthy();
  await user.click(screen.getByRole('tab', { name: 'View Ineffable by Oakcha' }));
  const panel = screen.getByRole('region', { name: 'Alternative details' });
  expect(within(panel).getByText('Ineffable')).toBeTruthy();
  expect(within(panel).queryByText('Musky Oakmoss')).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('Viewing Ineffable');
});
it('keeps comparison membership separate from the alternative being inspected', async () => {
  const user = userEvent.setup(); const { compare } = setup();
  await user.click(screen.getByRole('button', { name: 'Compare Ineffable' }));
  expect(compare).toHaveBeenCalledWith('oakcha-ineffable');
  expect(screen.getByRole('tab', { name: 'View Musky Oakmoss by Dossier' }).getAttribute('aria-selected')).toBe('true');
});
it('supports arrow-key selection without navigating or losing the row', async () => {
  const user = userEvent.setup(); setup();
  const first = screen.getByRole('tab', { name: 'View Musky Oakmoss by Dossier' });
  first.focus(); await user.keyboard('{ArrowRight}');
  expect(screen.getByRole('tab', { name: 'View Ineffable by Oakcha' }).getAttribute('aria-selected')).toBe('true');
});

it('clears the active filters when recovering from no matching alternatives', async () => {
  const user = userEvent.setup();
  render(<BenchContext.Provider value={{state:EMPTY_BENCH,status:'ready',setBottleSize:vi.fn(),setComparisonBottle:vi.fn(),saved:vi.fn(),setCollection:vi.fn(),compare:vi.fn(),clearCompare:vi.fn(),rate:vi.fn(),saveReview:vi.fn(),deleteReview:vi.fn(),notify:vi.fn()}}><OriginalStudioPage id="aventus" /></BenchContext.Provider>);
  await user.type(screen.getByRole('textbox', { name: 'Search alternatives' }), 'no-such-perfume');
  expect(screen.getByText('No alternatives match.')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Show all alternatives' }));
  expect(screen.getByRole('tab', { name: 'View Musky Oakmoss by Dossier' })).toBeTruthy();
  expect((screen.getByRole('textbox', { name: 'Search alternatives' }) as HTMLInputElement).value).toBe('');
});

it('takes readers to the selected dupe and back to the choices', async () => {
  const scroll = vi.fn();
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll });
  const user = userEvent.setup(); setup();
  await user.click(screen.getByRole('tab', { name: 'View Ineffable by Oakcha' }));
  const details = screen.getByRole('tabpanel');
  expect(document.activeElement).toBe(details);
  expect(within(details).getByRole('heading', { name: 'Ineffable' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Choose another dupe' }));
  expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'View Ineffable by Oakcha' }));
  expect(scroll).toHaveBeenCalled();
});

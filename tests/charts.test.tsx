// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PricePlot, ScorePlot } from '../src/Charts';
import { products } from '../src/catalog';

afterEach(cleanup);
it('plots true source prices on a shared zero baseline and excludes oils', () => {
  const items = products.filter(p => p.originalId === 'aventus');
  render(<PricePlot items={items} />);
  expect(screen.getByText(/USD \/ mL/)).toBeTruthy();
  expect(screen.getByText('0.00')).toBeTruthy();
  expect(screen.getByText('Musky Oakmoss')).toBeTruthy();
  expect(screen.queryByText(/Oil Perfumery Impression/)).toBeNull();
  const marks = [...document.querySelectorAll<HTMLElement>('[data-price-value]')];
  expect(marks.length).toBe(4);
  const values = marks.map(el => Number(el.dataset.priceValue));
  expect(values).toContain(0.98);
  const dossier = marks.find(el => el.dataset.priceValue === '0.98')!;
  const oakcha = marks.find(el => el.dataset.priceValue === '0.9')!;
  expect(parseFloat(dossier.style.width)).toBeGreaterThan(parseFloat(oakcha.style.width));
});
it('uses price selection as an operable button with the selected name', async () => {
  const user = userEvent.setup(); let chosen = '';
  render(<PricePlot items={products.filter(p => p.originalId === 'aventus')} onSelect={id => { chosen = id; }} activeId="oakcha-ineffable" />);
  const row = screen.getByRole('button', { name: /Ineffable.*0.90/ });
  expect(row.getAttribute('aria-pressed')).toBe('true');
  await user.click(row);
  expect(chosen).toBe('oakcha-ineffable');
});
it('shows missing personal ratings as untested rather than a plotted zero', () => {
  render(<ScorePlot items={[{ id: 'a', label: 'Similarity', value: null }, { id: 'b', label: 'Longevity', value: 4 }]} />);
  expect(screen.getByText('Not rated')).toBeTruthy();
  expect(document.querySelectorAll('[data-score-value]').length).toBe(1);
  expect(document.querySelector('[data-score-value]')?.getAttribute('data-score-value')).toBe('4');
});

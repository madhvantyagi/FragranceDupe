import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Stars } from '../src/components';

it('describes uncaptured retailer ratings as unverified, not unpublished', () => {
  const html = renderToStaticMarkup(<Stars rating={null} count={null} />);
  expect(html).toContain('Not verified');
  expect(html).not.toContain('Not published');
});

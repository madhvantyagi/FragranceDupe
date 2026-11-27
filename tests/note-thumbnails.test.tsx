// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import NoteSearch from '../src/NoteSearch';

afterEach(cleanup);

it('uses small note photos in the picker and falls back to the full photo if a thumbnail is unavailable', () => {
  render(<NoteSearch credits={false} />);
  fireEvent.change(screen.getByRole('combobox', { name: 'Add a note' }), { target: { value: 'wood' } });
  const image = within(screen.getByRole('listbox', { name: 'Matching notes' })).getAllByRole('presentation')[0] as HTMLImageElement;
  expect(image.getAttribute('src')).toMatch(/^\/images\/note-thumbnails\//);
  fireEvent.error(image);
  expect(image.getAttribute('src')).toMatch(/^\/images\/notes\//);
});

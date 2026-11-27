export function parseNoteQuery(params) {
  const values = params.getAll('note');
  if (values.length > 3 || values.some(value => value.length > 100)) return null;
  const notes = values.map(value => value.normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim());
  if (notes.some(note => !note || note.length > 100)) return null;
  return [...new Set(notes)].sort();
}

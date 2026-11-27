"""Render a local review gallery for the note image catalog."""

import json


PAGE = """<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>DupeFragrance · Note image catalog</title>
<style>
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  :root { color: #282822; background: #f3ebdd; font: 16px/1.5 system-ui, sans-serif; color-scheme: light; }
  body { max-width: 1260px; margin: auto; padding: 36px clamp(18px, 4vw, 56px); }
  header { margin: 0 0 28px; border-bottom: 1px solid #caba9f; padding-bottom: 22px; }
  h1 { margin: 0 0 .35em; font: 500 clamp(2.3rem, 6vw, 4.5rem)/1 Georgia, serif; letter-spacing: -.045em; }
  header p { margin: .3em 0; color: #55483a; }
  .toolbar { display: flex; flex-wrap: wrap; gap: 12px; align-items: end; }
  label { color: #3f4634; font-weight: 650; }
  select, button { display: block; font: inherit; color: inherit; min-height: 42px; border-radius: 5px; margin-top: 4px; padding: 6px 12px; border: 0; background: #fffbf3; }
  button { cursor: pointer; margin: 16px auto; padding-inline: 20px; }
  #results { color: #5a503e; margin: 14px 0; }
  #notes { list-style: none; padding: 0; margin: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 205px), 1fr)); gap: 14px; }
  li { min-width: 0; overflow: hidden; border: 1px solid #cfc4ae; border-radius: 6px; background: #faf5ec; }
  .photo { display: grid; place-items: center; aspect-ratio: 4 / 3; background: #e9dfcc; }
  img { display: block; width: 100%; height: 100%; min-height: 0; object-fit: contain; }
  .copy { padding: 10px 12px 12px; overflow-wrap: anywhere; }
  h2 { margin: 0; font: 500 1.3rem/1.16 Georgia, serif; }
  .match, .count, #credits { font-size: .84rem; color: #574c3a; }
  .count, .match { margin: .45em 0; }
  #credits { margin-top: 28px; }
  #credit-list li { border: 0; background: none; }
  a { color: #7b351d; text-underline-offset: 2px; }
  :focus-visible { outline: 2px solid #7b351d; outline-offset: 2px; }
</style>
<header>
  <h1>Fragrance note images</h1>
  <p id="coverage"></p>
</header>
<main>
  <div class="toolbar">
    <label>Image match<select id="mode">
      <option value="pictured">With images</option><option value="all">All notes</option>
      <option value="direct">Direct matches</option><option value="representative">Visual references</option>
      <option value="missing">Still needs an image</option>
    </select></label>
  </div>
  <p id="results" role="status"></p>
  <ul id="notes"></ul>
  <button type="button" id="more" hidden>Show more</button>
  <details id="credits"><summary>Image credits</summary>
    <p>Photographs were resized and converted to WebP.</p><ul id="credit-list"></ul>
  </details>
</main>
<script id="record" type="application/json">@@RECORD@@</script>
<script>
  const data = JSON.parse(document.querySelector('#record').textContent);
  const all = Object.values(data.notes);
  const size = 48;
  let limit = size;
  const mode = document.querySelector('#mode');
  const list = document.querySelector('#notes');
  const more = document.querySelector('#more');
  const format = new Intl.NumberFormat('en-US');
  const node = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const link = (text, href) => {
    const a = node('a', text);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  };
  const card = (note) => {
    const li = node('li');
    const copy = node('div', '', 'copy');
    const photo = data.photos[note.image];
    if (photo) {
      const frame = node('div', '', 'photo');
      const img = node('img');
      img.src = '../../public' + note.image;
      img.alt = note.match === 'direct' ? note.label : 'Visual reference: ' + note.imageNote;
      img.loading = 'lazy';
      img.decoding = 'async';
      frame.append(img);
      li.append(frame);
    }
    copy.append(node('h2', note.label));
    copy.append(node('p', format.format(note.verifiedListings) + ' verified listing' + (note.verifiedListings === 1 ? '' : 's'), 'count'));
    if (note.match === 'representative') copy.append(node('p', 'Visual reference: ' + note.imageNote, 'match'));
    if (note.match === 'missing') copy.append(node('p', 'Still needs an image', 'match'));
    li.append(copy);
    return li;
  };
  function render() {
    const filtered = all.filter(note =>
      mode.value === 'all' || note.match === mode.value || (mode.value === 'pictured' && note.image));
    const count = Math.min(limit, filtered.length);
    document.querySelector('#results').textContent = count === filtered.length
      ? format.format(count) + ' notes'
      : 'Showing ' + format.format(count) + ' of ' + format.format(filtered.length) + ' notes';
    list.replaceChildren(...filtered.slice(0, limit).map(card));
    more.hidden = count === filtered.length;
  }
  const pictured = all.filter(note => note.image).length;
  document.querySelector('#coverage').textContent = format.format(all.length) + ' note labels · ' +
    format.format(pictured) + ' with an image · ' + format.format(Object.keys(data.photos).length) + ' source photos';
  for (const photo of Object.values(data.photos)) {
    const credit = node('li');
    credit.append(link(photo.title, photo.source), ' · ' + photo.artist + ' · ', link(photo.license, photo.licenseUrl));
    document.querySelector('#credit-list').append(credit);
  }
  mode.addEventListener('input', () => { limit = size; render(); });
  more.addEventListener('click', () => { limit += size; render(); });
  render();
</script>
</html>
"""


def write_gallery(directory, manifest):
    directory.mkdir(parents=True, exist_ok=True)
    record = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    (directory / "gallery.html").write_text(PAGE.replace("@@RECORD@@", record), encoding="utf-8")

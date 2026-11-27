import fs from 'node:fs/promises';
const families = [
  ['hanken-grotesk', 'Hanken+Grotesk:wght@400..800'],
  ['public-sans', 'Public+Sans:wght@400..700'],
  ['newsreader', 'Newsreader:opsz,wght@6..72,400..600'],
];
await fs.mkdir('public/fonts', { recursive: true });
let output = '/* Open Font License families served by Google Fonts; latin subsets, self-hosted. */\n';
for (const [slug, family] of families) {
  const response = await fetch(`https://fonts.googleapis.com/css2?family=${family}&display=swap`, { headers: { 'User-Agent': 'Mozilla/5.0 AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36' } });
  if (!response.ok) throw Error(`${slug}: font CSS ${response.status}`);
  const css = await response.text();
  const blocks = css.match(/\/\* latin \*\/[\s\S]*?\}/g);
  if (!blocks?.length) throw Error(`${slug}: no Latin font declaration`);
  const block = blocks[blocks.length - 1];
  const url = block.match(/url\(([^)]+)\)/)?.[1];
  if (!url?.startsWith('https://fonts.gstatic.com/')) throw Error(`${slug}: unexpected font host`);
  const asset = await fetch(url);
  if (!asset.ok) throw Error(`${slug}: font bytes ${asset.status}`);
  await fs.writeFile(`public/fonts/${slug}.woff2`, Buffer.from(await asset.arrayBuffer()));
  output += block.replace(url, `/fonts/${slug}.woff2`) + '\n';
}
await fs.writeFile('src/fonts.css', output);
console.log('Three variable Latin webfonts downloaded from official Google Fonts.');

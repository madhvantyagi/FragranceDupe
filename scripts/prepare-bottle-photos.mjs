import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { catalogPool } from '../server/catalog.mjs';

const photoDirectory = 'public/images/catalog';
const manifestPath = 'src/data/bottle-thumbnails.json';
const maxInputBytes = 8 * 1024 * 1024;
const hosts = new Set([
  'andalusperfume.ma', 'armaf.com', 'bmhperfume.com', 'cdn.shopify.com', 'creedboutique.com',
  'divainparfums.co', 'edenperfumes.co.uk', 'images.squarespace-cdn.com', 'imperian.co.uk',
  'lelabo.ips.photos', 'my.khadlaj-perfumes.com', 'n.nordstrommedia.com', 'parfumshop.ma',
  'royaloudboutique.com', 'scentlimited.co.uk', 'shop.alharamainperfumes.com',
  'static.zara.net', 'static1.squarespace.com', 'us.afnan.com', 'us.louisvuitton.com',
  'us.parfums-de-marly.com', 'www.bykilian.com', 'www.dior.com', 'www.diskont.ba',
  'www.franciskurkdjian.com', 'www.lattafa-usa.com', 'www.misteroud.com',
  'www.pariscornerperfumes.com', 'www.tomfordbeauty.com', 'www.xerjoff.com', 'www.yslbeautyus.com',
]);
const formats = new Map([
  ['image/jpeg', 'jpeg'], ['image/png', 'png'], ['image/webp', 'webp'],
  ['image/avif', 'avif'], ['image/gif', 'gif'],
]);
const nextRequest = new Map();
const hostBlocked = new Set();
const { values } = parseArgs({ options: { originals: { type: 'string', default: '24' } } });
const originalsLimit = Number(values.originals);
if (!Number.isSafeInteger(originalsLimit) || originalsLimit < 0 || originalsLimit > 10_000) {
  throw new Error('--originals must be an integer between 0 and 10000.');
}

async function json(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function sources() {
  const [originals, official, core, extra] = await Promise.all(
    ['originals', 'original-photos', 'products-core', 'products-extra'].map(name => json(`src/data/${name}.json`)),
  );
  const urls = [...originals, ...Object.values(official), ...core, ...extra].map(row => row.image);
  const pool = originalsLimit ? catalogPool() : null;
  if (originalsLimit && !pool) throw new Error('Set DUBE_DATABASE_URL for the catalog or use --originals 0.');
  if (pool) {
    try {
      const { rows } = await pool.query(`
        select dupe_image_url from dube_site.dupes
        where original_id in (
          select id from dube_site.originals
          order by dupe_count desc, name collate "C", house collate "C", id limit $1
        )`, [originalsLimit]);
      urls.push(...rows.map(row => row.dupe_image_url));
    } finally {
      await pool.end();
    }
  }
  return [...new Set(urls.filter(url => url?.startsWith('https://')))];
}

async function download(original, timeout = AbortSignal.timeout(12_000)) {
  const url = new URL(original);
  // Fetch only reviewed media hosts, including across redirects.
  for (let hops = 0; hops < 3; hops++) {
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !hosts.has(url.hostname)) {
      throw new Error('Image host is outside the allowlist');
    }
    const time = Math.max(Date.now(), nextRequest.get(url.hostname) ?? 0);
    nextRequest.set(url.hostname, time + 160);
    if (time > Date.now()) await wait(time - Date.now(), undefined, { signal: timeout });
    if (hostBlocked.has(url.hostname)) throw new Error('Image host is rate limiting requests');
    const response = await fetch(url, {
      signal: timeout,
      redirect: 'manual',
      headers: { Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8' },
    });
    const redirect = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && redirect) {
      await response.body?.cancel();
      url.href = new URL(redirect, url).href;
      continue;
    }
    const format = formats.get(response.headers.get('content-type')?.split(';')[0]);
    if (response.status === 429) hostBlocked.add(url.hostname);
    if (!response.ok || !format || Number(response.headers.get('content-length')) > maxInputBytes) {
      await response.body?.cancel();
      throw new Error(`Invalid image response (HTTP ${response.status})`);
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > maxInputBytes) throw new Error('Image download size exceeds limit');
      chunks.push(chunk);
    }
    return { format, input: Buffer.concat(chunks, bytes) };
  }
  throw new Error('Too many image redirects');
}

function sizedUrl(source) {
  const url = new URL(source);
  if (url.hostname === 'cdn.shopify.com' || /^\/cdn\/shop\/(files|products)\//.test(url.pathname)) {
    url.searchParams.set('width', '640');
  } else if (url.hostname === 'images.squarespace-cdn.com' || url.hostname === 'static1.squarespace.com') {
    url.searchParams.set('format', '750w');
  }
  return url.href;
}

function optimize({ format, input }) {
  return new Promise((resolve, reject) => {
    const child = execFile('magick', [
      '-limit', 'width', '8192', '-limit', 'height', '8192', '-limit', 'area', '24MP',
      '-limit', 'memory', '128MiB', '-limit', 'map', '256MiB', '-limit', 'disk', '0',
      '-limit', 'thread', '1', `${format}:-[0]`, '-auto-orient', '-colorspace', 'sRGB',
      '-thumbnail', '640x640>', '-strip', '-quality', '82', 'webp:-',
    ], { encoding: 'buffer', maxBuffer: 128 * 1024, timeout: 5000 }, (error, bytes) => {
      if (error) reject(error);
      else resolve(bytes);
    });
    child.stdin.on('error', reject);
    child.stdin.end(input);
  });
}

await mkdir(photoDirectory, { recursive: true });
const index = await json(manifestPath).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return {};
});
const queue = await sources();
let processed = 0, reused = 0, failed = 0;
console.log(`Preparing ${queue.length} source photos for up to ${originalsLimit} catalog originals and the featured collection.`);
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let url = queue.shift(); url; url = queue.shift()) {
    const previous = index[url];
    if (previous && await access(join('public', previous)).then(() => true, () => false)) {
      reused++;
      continue;
    }
    try {
      const resized = sizedUrl(url);
      const photo = await download(resized).catch(error => {
        if (resized === url || hostBlocked.has(new URL(url).hostname)) throw error;
        return download(url);
      });
      const bytes = await optimize(photo);
      const revision = createHash('sha256').update(bytes).digest('hex').slice(0, 24);
      const file = `${revision}.webp`;
      await writeFile(join(photoDirectory, file), bytes);
      index[url] = `/images/catalog/${file}`;
      if (++processed % 50 === 0) console.log(`Prepared ${processed} photos.`);
    } catch (error) {
      failed++;
      console.warn(`Photo skipped (${new URL(url).hostname}): ${error.code || error.message.split('\n')[0]}`);
    }
  }
}));
const ordered = Object.fromEntries(Object.entries(index).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(manifestPath + '.tmp', JSON.stringify(ordered, null, 2) + '\n');
await rename(manifestPath + '.tmp', manifestPath);
console.log(`Optimized ${processed} photos, reused ${reused}, skipped ${failed}.`);

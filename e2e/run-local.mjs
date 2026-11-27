import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { spawn } from 'node:child_process';
import { catalogPool } from '../server/catalog.mjs';
import { createWebsite } from '../server/index.mjs';
import { createSessionVerifier } from '../server/session.mjs';

// This harness accepts only a local, pre-existing snapshot. It never makes Auth network requests.
const envText = readFileSync('.local-data/dube-local-test.env', 'utf8');
const match = /^DUBE_DATABASE_URL=(.*)$/m.exec(envText);
if (!match) throw new Error('Local catalog configuration is missing.');
const database = new URL(match[1].trim().replace(/^(['"])(.*)\1$/, '$2'));
const socket = database.searchParams.get('host');
if (!['postgres:', 'postgresql:'].includes(database.protocol)
  || !['localhost', '127.0.0.1', '[::1]'].includes(database.hostname)
  || [...database.searchParams.keys()].some(key => !['host', 'port'].includes(key))
  || database.searchParams.getAll('host').length > 1 || database.searchParams.getAll('port').length > 1
  || (socket !== null && (!isAbsolute(socket) || socket.includes(',') || socket.includes('\0')))) {
  throw new Error('The E2E database must be a single loopback host or local Unix socket.');
}

const userId = '11111111-1111-4111-8111-111111111111';
const guestId = '22222222-2222-4222-8222-222222222222';
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function testToken(id, isAnonymous) {
  return [encode({ alg: 'HS256', typ: 'JWT' }), encode({
    iss: 'https://wrqxbjfcsosggliphnze.supabase.co/auth/v1', aud: 'authenticated', role: 'authenticated',
    sub: id, is_anonymous: isAnonymous, session_id: randomBytes(16).toString('hex'),
    exp: Math.floor(Date.now() / 1000) + 3600,
  }), randomBytes(32).toString('base64url')].join('.');
}
const token = testToken(userId, false);
const guestToken = testToken(guestId, true);
const authUsers = new Map([
  [`Bearer ${token}`, { id: userId, is_anonymous: false }],
  [`Bearer ${guestToken}`, { id: guestId, is_anonymous: true }],
]);
const verifySession = createSessionVerifier({
  key: 'sb_publishable_test', allowGuest: true,
  fetchAuth: async (_url, request) => {
    const user = authUsers.get(request.headers.authorization);
    return user ? Response.json(user) : new Response(null, { status: 401 });
  },
});
const pool = catalogPool(database.toString());
const output = mkdtempSync(join(tmpdir(), 'dupe-e2e-'));
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || (existsSync(chrome) ? chrome : undefined);
async function run(command, args, env = process.env) {
  const child = spawn(command, args, { stdio: 'inherit', env });
  return await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', (status, signal) => resolve(signal ? 1 : status)); });
}
let server;
try {
  const { rows: [counts] } = await pool.query(`select
    (select count(*)::int from dube_site.originals)
      + (select count(*)::int from dube_site.original_aliases) as original_records,
    (select count(*)::int from dube_site.dupes) as dupes`);
  if (counts.original_records !== 1557 || counts.dupes !== 2749) throw new Error('The local catalog does not match the expected snapshot.');
  console.log(`Local catalog: ${counts.original_records} original records including aliases, ${counts.dupes} dupes. Artifacts: ${output}`);
  if (await run('npm', ['run', 'build'], { ...process.env, VITE_DUBE_LOCAL_CATALOG: '1' }) !== 0) {
    throw new Error('Build failed; E2E tests were not started.');
  }
  const website = createWebsite({ pool, verifySession });
  server = createServer((req, res) => void website(req, res).catch(() => {
    if (res.headersSent) res.destroy(); else { res.writeHead(500); res.end(); }
  }));
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const code = await run(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)], {
    ...process.env, DUBE_E2E_URL: origin, DUBE_E2E_TEST_TOKEN: token,
    DUBE_E2E_GUEST_TOKEN: guestToken, DUBE_E2E_OUTPUT_DIR: output,
    ...(browser ? { PLAYWRIGHT_CHROMIUM_EXECUTABLE: browser } : {}),
  });
  process.exitCode = code ?? 1;
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  await pool.end();
}

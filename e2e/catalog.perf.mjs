import { expect, test } from '@playwright/test';
import { performance } from 'node:perf_hooks';

const authOrigin = 'https://wrqxbjfcsosggliphnze.supabase.co';
const user = {
  id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated',
  email: 'tester@example.test', user_metadata: { full_name: 'Test User' },
  app_metadata: { provider: 'google' }, created_at: '2026-11-21T00:00:00Z', is_anonymous: false,
};

test('measures decoded visible local catalog photos and search', async ({ browser, baseURL }, info) => {
  const token = process.env.DUBE_E2E_TEST_TOKEN;
  const origin = new URL(baseURL);
  if (!token || origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || !origin.port) throw new Error('Use the local E2E harness.');
  const mobile = info.project.name === 'mobile';
  for (let iteration = 1; iteration <= 3; iteration++) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1,
      reducedMotion: 'reduce', serviceWorkers: 'block',
    });
    try {
      const page = await context.newPage();
      await page.route('**/*', route => {
        const destination = new URL(route.request().url());
        const sendsToken = Object.values(route.request().headers()).some(value => value.includes(token));
        if (destination.origin !== origin.origin && sendsToken) return route.abort();
        return route.continue();
      });
      await page.route(authOrigin + '/**', route => {
        const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        if (route.request().headers().authorization !== `Bearer ${token}`) return route.fulfill({ status: 401, headers });
        if (new URL(route.request().url()).pathname.endsWith('/auth/v1/user')) return route.fulfill({ status: 200, headers, json: user });
        return route.fulfill({ status: 404, headers });
      });
      await page.addInitScript(({ testUser, accessToken }) => {
        window.localStorage.setItem('dube-auth', JSON.stringify({ access_token: accessToken, refresh_token: 'test-refresh-token', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: testUser }));
      }, { testUser: user, accessToken: token });
      for (const pass of ['fresh-context', 'same-context-repeat']) {
        const start = performance.now();
        await page.goto('/#/catalog/aventus', { waitUntil: 'commit' });
        const original = page.locator('.original-specimen img').first();
        await original.scrollIntoViewIfNeeded();
        const originalInfo = await decodedVisibleLocalPhoto(original, origin.origin);
        const originalMs = performance.now() - start;
        const dupe = page.locator('.alternative-tab img').first();
        await dupe.scrollIntoViewIfNeeded();
        const dupeInfo = await decodedVisibleLocalPhoto(dupe, origin.origin);
        const dupeMs = performance.now() - start;
        await page.goto('/#/fragrances', { waitUntil: 'commit' });
        const search = page.getByRole('textbox', { name: 'Search original fragrances' });
        await expect(search).toBeVisible();
        const searchStart = performance.now();
        await search.fill('Cr Av');
        await expect(page.locator('.verified-original[href^="#/catalog/aventus?"]')).toBeVisible();
        const searchMs = performance.now() - searchStart;
        console.log(JSON.stringify({ viewport: info.project.name, context: iteration, pass,
          original_ms: Math.round(originalMs), dupe_ms: Math.round(dupeMs), search_ms: Math.round(searchMs),
          original_width: originalInfo.width, dupe_width: dupeInfo.width,
          original_source: originalInfo.path, dupe_source: dupeInfo.path }));
      }
    } finally { await context.close(); }
  }
});

async function decodedVisibleLocalPhoto(locator, origin) {
  return locator.evaluate(async (img, expectedOrigin) => {
    await img.decode();
    const src = new URL(img.currentSrc);
    const rect = img.getBoundingClientRect();
    if (!img.complete || img.naturalWidth <= 0 || src.origin !== expectedOrigin || !src.pathname.startsWith('/images/catalog/')
      || rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth) {
      throw new Error('Photo was not decoded, visible in the viewport, and served from the local catalog.');
    }
    return { width: img.naturalWidth, path: src.pathname };
  }, origin);
}

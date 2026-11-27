import { expect, test } from '@playwright/test';

test.skip(process.env.VITE_DUBE_ANALYTICS !== '1', 'Build with VITE_DUBE_ANALYTICS=1');

const origin = 'https://wrqxbjfcsosggliphnze.supabase.co';

async function captureAnalytics(page) {
  const hits = [];
  await page.route('**/api/analytics', async route => {
    const hit = { ...route.request().postDataJSON(), authorization: route.request().headers().authorization };
    await route.fulfill({ status: 204 });
    hits.push(hit);
  });
  return hits;
}

async function openPreferences(page) {
  await page.getByText('Analytics preferences', { exact: true }).click();
  return page.getByRole('checkbox', { name: 'Share usage analytics' });
}

test('analytics measures foreground time after consent and stops after opt-out', async ({ page }) => {
  const hits = await captureAnalytics(page);
  await page.clock.install();
  await page.addInitScript(() => {
    window.testVisibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { get: () => window.testVisibility });
    document.hasFocus = () => window.testVisibility === 'visible';
  });
  await page.goto('/');
  const preference = await openPreferences(page);
  await page.clock.runFor(16_000);
  expect(hits).toHaveLength(0);

  await preference.check();
  await expect.poll(() => hits.length).toBe(1);
  expect(hits[0]).toMatchObject({ event: 'visit', seconds: 0 });
  await expect.poll(async () => {
    await page.clock.runFor(16_000);
    return hits.at(-1).seconds;
  }).toBeGreaterThan(0);
  await page.evaluate(() => {
    window.testVisibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const settled = await page.evaluate(() => JSON.parse(sessionStorage.getItem('dube-analytics-visit')).activeMs);
  await page.clock.runFor(30_000);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('dube-analytics-visit')).activeMs)).toBe(settled);

  await page.evaluate(() => {
    window.testVisibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.keyboard.press('Shift');
  await page.clock.runFor(16_000);
  await expect.poll(() => hits.at(-1).seconds).toBeGreaterThan(Math.floor(settled / 1000));

  await page.clock.runFor(65_000);
  const idle = await page.evaluate(() => JSON.parse(sessionStorage.getItem('dube-analytics-visit')).activeMs);
  await page.clock.runFor(16_000);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('dube-analytics-visit')).activeMs)).toBe(idle);

  const initial = hits[0];
  await page.clock.fastForward(31 * 60_000);
  await page.keyboard.press('Shift');
  await expect.poll(() => hits.at(-1).visit).not.toBe(initial.visit);
  expect(hits.at(-1)).toMatchObject({ visitor: initial.visitor, seconds: 0 });

  await preference.uncheck();
  const optedOutCount = hits.length;
  await page.clock.runFor(16_000);
  expect(hits).toHaveLength(optedOutCount);
  expect(await page.evaluate(() => localStorage.getItem('dube-analytics-browser'))).toBeNull();
});

test('browser privacy signal overrides a stored opt-in', async ({ page }) => {
  const hits = await captureAnalytics(page);
  await page.addInitScript(() => {
    localStorage.setItem('dube-analytics-choice', 'yes');
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true });
  });
  await page.clock.install();
  await page.goto('/');
  await expect(await openPreferences(page)).toBeDisabled();
  await page.clock.runFor(16_000);
  expect(hits).toHaveLength(0);
});

test('the PKCE callback submits one login event and survives a reload', async ({ page }) => {
  const hits = await captureAnalytics(page);
  const accessToken = process.env.DUBE_E2E_TEST_TOKEN;
  const user = {
    id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated',
    email: 'tester@example.test', user_metadata: { full_name: 'Test User' },
    app_metadata: { provider: 'google' }, created_at: '2026-11-21T00:00:00Z',
  };
  let exchanges = 0;
  await page.route(origin + '/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path.endsWith('/auth/v1/token')) {
      exchanges++;
      return route.fulfill({ headers, json: { access_token: accessToken, refresh_token: 'test-refresh-token', token_type: 'bearer', expires_in: 3600, user } });
    }
    if (path.endsWith('/auth/v1/user')) return route.fulfill({ headers, json: user });
    if (path.endsWith('/dube_profiles')) return route.fulfill({ headers, json: { display_name: 'Test User' } });
    return route.fulfill({ headers, json: [] });
  });
  await page.goto('/');
  await (await openPreferences(page)).check();
  await expect.poll(() => hits.length).toBe(1);
  await page.evaluate(() => localStorage.setItem('dube-auth-code-verifier', JSON.stringify('test-verifier')));
  await page.goto('/auth/callback?code=test-code');
  await expect.poll(() => hits.filter(hit => hit.event === 'login').length).toBe(1);
  const login = hits.find(hit => hit.event === 'login');
  expect(login.authorization).toBe(`Bearer ${accessToken}`);
  expect(login.visitor).toBe(hits[0].visitor);
  await expect(page).toHaveURL(/\/#\//);
  await page.reload();
  await expect(page.getByRole('banner')).toBeVisible();
  expect(exchanges).toBe(1);
  expect(hits.filter(hit => hit.event === 'login')).toHaveLength(1);
});

import { expect, test } from '@playwright/test';

const SUPABASE = 'https://wrqxbjfcsosggliphnze.supabase.co';
const testUser = {
  id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated',
  email: 'tester@example.test', user_metadata: { full_name: 'Test User' }, app_metadata: { provider: 'google' },
  created_at: '2026-11-21T00:00:00Z',
};

const guestUser = {
  ...testUser, id: '22222222-2222-4222-8222-222222222222', email: '',
  app_metadata: { provider: 'anonymous' }, user_metadata: {}, is_anonymous: true,
};

// Existing sessions are seeded unless the test exercises fresh guest enrollment.
test.beforeEach(async ({ page }, info) => {
  const token = process.env.DUBE_E2E_TEST_TOKEN;
  const guestToken = process.env.DUBE_E2E_GUEST_TOKEN;
  if (!token || !guestToken) throw new Error('Run this suite through npm run test:e2e:local to provide isolated local identities.');
  const origin = new URL(process.env.DUBE_E2E_URL || 'http://invalid');
  if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || !origin.port) {
    throw new Error('The browser E2E suite must target an isolated loopback server.');
  }
  await page.route('**/*', route => {
    const destination = new URL(route.request().url());
    const sendsToken = Object.values(route.request().headers()).some(value => value.includes(token) || value.includes(guestToken));
    if (destination.origin !== origin.origin && sendsToken) return route.abort();
    return route.continue();
  });
  const benchEntries = new Map();
  await page.route(SUPABASE + '/**', route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (path.endsWith('/auth/v1/signup')) return route.fulfill({ headers, json: {
      access_token: guestToken, refresh_token: 'guest-refresh-token', token_type: 'bearer', expires_in: 3600, user: guestUser,
    } });
    const bearer = route.request().headers().authorization;
    const user = bearer === `Bearer ${guestToken}` ? guestUser : bearer === `Bearer ${token}` ? testUser : null;
    if (!user) return route.fulfill({ status: 401, headers, json: { message: 'Unrecognized test identity' } });
    if (path.endsWith('/auth/v1/user')) return route.fulfill({ status: 200, headers, json: user });
    if (path.endsWith('/auth/v1/logout')) return route.fulfill({ status: 204, headers });
    if (path.endsWith('/dube_profiles')) return route.fulfill({ status: 200, headers, json: { display_name: 'Test User' } });
    if (path.endsWith('/dube_bench_entries')) {
      if (route.request().method() === 'POST') {
        const payload = route.request().postDataJSON();
        const rows = Array.isArray(payload) ? payload : [payload];
        if (rows.some(row => row.user_id !== user.id)) return route.fulfill({ status: 403, headers });
        const ignoreDuplicates = route.request().headers().prefer.includes('resolution=ignore-duplicates');
        for (const row of rows) {
          const key = `${row.user_id}:${row.kind}:${row.product_id}`;
          if (!ignoreDuplicates || !benchEntries.has(key)) benchEntries.set(key, row);
        }
        return route.fulfill({ status: 201, headers });
      }
      const entries = [...benchEntries.values()].filter(row => row.user_id === user.id && row.value !== null
        && url.searchParams.get('user_id') === `eq.${row.user_id}`);
      return route.fulfill({ status: 200, headers, json: entries });
    }
    return route.fulfill({ status: 404, headers, json: { message: 'Unexpected test request' } });
  });
  if (info.title.startsWith('guest ')) return;
  await page.addInitScript(({ user, accessToken }) => {
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    window.localStorage.setItem('dube-auth', JSON.stringify({
      access_token: accessToken, refresh_token: 'test-refresh-token', token_type: 'bearer',
      expires_in: 3600, expires_at: expiresAt, user,
    }));
  }, { user: testUser, accessToken: token });
});

test('guest opens a catalog deep link and keeps the same session after reloading', async ({ page }) => {
  let signups = 0;
  page.on('request', request => { if (request.url() === SUPABASE + '/auth/v1/signup') signups++; });
  await page.goto('/#/catalog/aventus');
  await expect(page.getByRole('button', { name: 'Add Aventus to wishlist', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toHaveCount(0);
  expect(signups).toBe(1);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Add Aventus to wishlist', exact: true })).toBeVisible();
  expect(signups).toBe(1);
});

test('guest Web Analytics counts default traffic, redacts URLs, and respects opt-out', async ({ page }) => {
  test.skip(process.env.VITE_VERCEL_ENV !== 'production', 'Build with VITE_VERCEL_ENV=production');
  const hits = [];
  let scriptLoads = 0;
  await page.route('**/_vercel/insights/script.js', route => {
    scriptLoads++;
    return route.fulfill({ contentType: 'text/javascript', body: `
      let beforeSend;
      window.va = (action, details) => {
        if (action === 'beforeSend') beforeSend = details;
        if (action !== 'pageview') return;
        const url = new URL(details.path, location.origin);
        url.search = location.search;
        url.hash = location.hash;
        const event = beforeSend({type: 'pageview', url: url.href});
        if (event) void fetch('/_vercel/insights/view', {
          method: 'POST', body: JSON.stringify({ ...event, route: details.route }),
        });
      };
      for (const [action, details] of window.vaq) window.va(action, details);
    ` });
  });
  await page.route('**/_vercel/insights/view', route => {
    hits.push(route.request().postDataJSON());
    return route.fulfill({ status: 204 });
  });

  await page.goto('/?utm_source=synthetic-private-value#/catalog/aventus?query=synthetic-private-value');
  const footer = page.getByRole('contentinfo');
  await expect(footer).toBeVisible();
  await expect(footer.getByText(/analytics|privacy preferences/i)).toHaveCount(0);
  const choice = page.getByRole('checkbox', { name: 'Share page view analytics' });
  const origin = new URL(page.url()).origin;
  await expect.poll(() => hits).toEqual([{ type: 'pageview', url: origin + '/catalog', route: '/catalog' }]);

  async function navigate(name) {
    const toggle = page.getByRole('button', { name: 'Toggle navigation' });
    if (await toggle.isVisible()) await toggle.click();
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name }).click();
  }

  await navigate('Notes');
  await expect.poll(() => hits.at(-1)).toEqual({ type: 'pageview', url: origin + '/notes', route: '/notes' });
  await page.getByRole('link', { name: 'Account', exact: true }).click();
  await page.getByText('Privacy preferences', { exact: true }).click();
  await expect(choice).toBeChecked();
  await expect.poll(() => hits.at(-1)?.route).toBe('/profile');
  const count = hits.length;
  await choice.uncheck();
  await navigate('Rankings');
  await expect(page).toHaveURL(/#\/benches$/);
  expect(hits).toHaveLength(count);
  expect(scriptLoads).toBe(1);
  await page.reload();
  await page.getByRole('link', { name: 'Account', exact: true }).click();
  await page.getByText('Privacy preferences', { exact: true }).click();
  await expect(choice).not.toBeChecked();
  expect(scriptLoads).toBe(1);
});

test('guest Web Analytics skips a saved opt-out and browser privacy signals', async ({ page }) => {
  test.skip(process.env.VITE_VERCEL_ENV !== 'production', 'Build with VITE_VERCEL_ENV=production');
  await page.addInitScript(() => localStorage.setItem('dube-analytics-choice', 'no'));
  await page.goto('/#/profile');
  const preferences = page.getByText('Privacy preferences', { exact: true });
  const choice = page.getByRole('checkbox', { name: 'Share page view analytics' });
  await preferences.click();
  await expect(choice).not.toBeChecked();
  await expect(page.locator('script[src="/_vercel/insights/script.js"]')).toHaveCount(0);
  await page.addInitScript(() => {
    localStorage.setItem('dube-web-analytics-choice', 'yes');
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true });
  });
  await page.reload();
  await preferences.click();
  await expect(choice).toBeDisabled();
  await expect(choice).not.toBeChecked();
  await expect(page.locator('script[src="/_vercel/insights/script.js"]')).toHaveCount(0);
});

test('signing out of an existing account opens a guest profile', async ({ page }) => {
  await page.goto('/#/profile');
  await expect(page.getByRole('heading', { name: 'Your profile' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Guest profile' })).toBeVisible();
  await expect(page.getByText(testUser.email)).toHaveCount(0);
});

test('guest keeps a failed review draft and restores a confirmed review after reload', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(AbortSignal, 'any', { value: undefined });
    Object.defineProperty(AbortSignal, 'timeout', { value: undefined });
  });
  let rejectNextSave = true;
  await page.route(`${SUPABASE}/rest/v1/dube_bench_entries?*`, async route => {
    if (route.request().method() !== 'POST' || !rejectNextSave) return route.fallback();
    rejectNextSave = false;
    await route.fulfill({ status: 400, json: { message: 'Test write failure' } });
  });
  const accountLoad = page.waitForResponse(response => response.url().includes('/dube_bench_entries?') && response.request().method() === 'GET');
  await page.goto('/#/product/oakcha-sinful');
  expect((await accountLoad).ok()).toBe(true);
  await page.getByRole('button', { name: 'Write a review' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Rate this dupe' });
  for (const criterion of ['Scent quality', 'Longevity', 'Projection', 'Dry-down', 'Value']) {
    await dialog.getByRole('radio', { name: `${criterion}: 4 out of 5` }).check();
  }
  const notes = dialog.getByRole('textbox', { name: /Wear notes/ });
  await notes.fill('Cherry fades into a soft vanilla finish.');
  await dialog.getByRole('button', { name: 'Save your review' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Your review could not be saved');
  await expect(notes).toHaveValue('Cherry fades into a soft vanilla finish.');
  await dialog.getByRole('button', { name: 'Save your review' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Review saved.' })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Cherry fades into a soft vanilla finish.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Edit review' }).first().click();
  await page.getByRole('button', { name: 'Delete review' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Your review was deleted.' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Write a review' }).first()).toBeVisible();
  await expect(page.getByText('Cherry fades into a soft vanilla finish.', { exact: false })).toHaveCount(0);
});

test('guest builds a fragrance wishlist and moves a purchase to the owned shelf', async ({ page }, info) => {
  await page.goto('/');
  const header = page.getByRole('banner');
  const collectionLink = header.getByRole('link', { name: 'Fragrance collection' });
  await expect(header.getByRole('link', { name: 'Account' })).toBeVisible();
  await expect(collectionLink.locator('xpath=following-sibling::*[1]')).toHaveAccessibleName('Account');
  if (info.project.name === 'desktop') {
    await page.setViewportSize({ width: 976, height: 900 });
    const headerFits = await header.evaluate(element => element.scrollWidth <= element.clientWidth);
    expect(headerFits, 'The new header controls fit at the desktop navigation breakpoint').toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
  }
  await collectionLink.click();
  const collection = page.getByRole('region', { name: 'Fragrance collection' });
  await collection.getByRole('button', { name: 'Add fragrance' }).click();
  await collection.getByRole('searchbox', { name: 'Find a fragrance' }).fill('Aventus');
  await collection.getByRole('button', { name: 'Add Creed Aventus to Want to buy', exact: true }).click();
  await expect(collection.getByRole('link', { name: 'Aventus', exact: true })).toBeVisible();
  await page.reload();
  await expect(collection.getByRole('link', { name: 'Aventus', exact: true })).toBeVisible();
  await collection.getByRole('button', { name: 'Mark Aventus as owned' }).click();
  await expect(collection.getByRole('link', { name: 'Aventus', exact: true })).toHaveCount(0);
  await collection.getByRole('button', { name: /^I own/ }).click();
  await expect(collection.getByRole('link', { name: 'Aventus', exact: true })).toBeVisible();
  await assertFits(page, '.profile-page, .profile-page h1, .profile-page h2, .profile-page button, .site-header');
  await page.screenshot({ path: info.outputPath('profile-collection.png'), fullPage: true, style: '.toast { visibility: hidden; }' });
  await collection.getByRole('button', { name: 'Remove Aventus from collection' }).click();
  await expect(collection.getByRole('heading', { name: 'Your shelf is empty' })).toBeVisible();
  await page.reload();
  await collection.getByRole('button', { name: /^I own/ }).click();
  await expect(collection.getByRole('heading', { name: 'Your shelf is empty' })).toBeVisible();
});

test('adds an original and a dupe directly from their detail pages', async ({ page }) => {
  await page.goto('/#/catalog/aventus');
  await page.getByRole('button', { name: 'Add Aventus to wishlist', exact: true }).click();
  await page.getByRole('link', { name: 'View Aventus in your wishlist' }).click();
  const collection = page.getByRole('region', { name: 'Fragrance collection' });
  await expect(collection.getByRole('link', { name: 'Aventus', exact: true })).toBeVisible();
  await page.goto('/#/product/oakcha-sinful');
  await page.getByRole('button', { name: 'Add Sinful to wishlist', exact: true }).click();
  await page.getByRole('link', { name: 'View Sinful in your wishlist' }).click();
  await expect(collection.getByRole('link', { name: 'Sinful', exact: true })).toBeVisible();
  await expect(collection.getByRole('link', { name: 'Aventus', exact: true })).toBeVisible();
});

function catalogUrl(response, query) {
  const url = new URL(response.url());
  return url.pathname === '/api/catalog/originals' && url.searchParams.get('q') === query;
}

async function assertFits(page, selector) {
  const bad = await page.locator(selector).evaluateAll(elements => {
    const width = document.documentElement.clientWidth;
    return elements.filter(el => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && (rect.left < -1 || rect.right > width + 1);
    }).map(el => el.textContent?.trim().slice(0, 80));
  });
  expect(bad).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

test('finds fragrance dupes by multiple notes and keeps the note selection on return', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.getByRole('banner')).toBeVisible();
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  if (!await navigation.isVisible()) await page.getByRole('button', { name: 'Toggle navigation' }).click();
  await navigation.getByRole('link', { name: 'Notes', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Find fragrances by note' })).toBeVisible();
  await page.getByRole('button', { name: 'Bergamot', exact: true }).click();
  const picker = page.getByRole('combobox', { name: 'Add a note' });
  await picker.fill('vanil');
  await expect(page.getByRole('option', { name: 'Vanilla', exact: true })).toBeVisible();
  if (info.project.name === 'desktop') {
    await picker.press('ArrowDown');
    await expect(page.getByRole('option', { name: 'Vanilla', exact: true })).toHaveAttribute('aria-selected', 'true');
    await picker.press('Enter');
  } else {
    await page.getByRole('option', { name: 'Vanilla', exact: true }).tap();
  }
  await expect(page.locator('.note-fragrances li').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Vanilla' })).toBeVisible();
  await expect(page.getByText('Photo credit', { exact: true })).toHaveCount(0);
  await assertFits(page, '.note-page, .note-controls, .note-fragrances, .site-header');
  if (info.project.name === 'desktop') await page.screenshot({ path: info.outputPath('notes-search.png') });
  await page.locator('.note-fragrances').getByRole('link', { name: /^Dupes for/ }).first().click();
  await expect(page.getByRole('heading', { name: /^Dupes for/ })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Remove Bergamot' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Vanilla' })).toBeVisible();
});

test('keeps each dupe action row aligned to its card as the window grows', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Desktop resize regression');
  await page.goto('/#/fragrance/lost-cherry');
  await expect(page.getByRole('tab', { name: 'View Sinful by Oakcha' })).toBeVisible();
  for (const width of [1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    const alignment = await page.locator('.alternative-tabs').evaluate(tabs => {
      const rows = tabs.parentElement.querySelector('.alternative-membership').children;
      return [...tabs.children].map((card, i) => {
        const a = card.getBoundingClientRect(), b = rows[i].getBoundingClientRect();
        return Math.abs(a.left - b.left) < 1 && Math.abs(a.right - b.right) < 1;
      });
    });
    expect(alignment.length).toBeGreaterThan(3);
    expect(alignment.every(Boolean)).toBe(true);
  }
});

test('searches, opens a real original with linked dupes, and returns to the same search', async ({ page }, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/#/fragrances');
  await expect(page.locator('.verified-originals li')).toHaveCount(24);
  const query = 'Cr Av';
  const response = page.waitForResponse(r => catalogUrl(r, query));
  const start = performance.now();
  await page.getByRole('textbox', { name: 'Search original fragrances' }).fill(query);
  expect((await response).ok()).toBe(true);
  const result = page.locator('.verified-original[href^="#/catalog/aventus?"]');
  await expect(result).toBeVisible();
  console.log(`${info.project.name} search input to visible result: ${Math.round(performance.now() - start)} ms`);
  await result.click();
  await expect(page.getByRole('heading', { name: 'Dupes for Aventus', exact: true })).toBeVisible();
  await expect(page.getByText(/17 listings from 13 brands/)).toBeVisible();
  const cards = page.getByRole('tablist', { name: 'Choose a dupe' });
  await expect(cards.getByRole('tab')).toHaveCount(17);
  const dossierCard = cards.getByRole('tab', { name: 'View Musky Oakmoss by Dossier' });
  const dossier = page.getByRole('tabpanel');
  await expect(dossier.getByRole('heading', { name: 'Musky Oakmoss', exact: true })).toBeVisible();
  await expect(dossier.getByRole('link', { name: 'Seller-stated inspiration' })).toHaveAttribute('href', /^https:\/\//);
  await expect(dossier.getByRole('link', { name: 'Original source' })).toHaveAttribute('href', /^https:\/\//);
  await expect(dossier.getByRole('link', { name: 'View product' })).toHaveAttribute('href', /dossier\.co/);
  await expect(dossier.getByRole('region', { name: 'Retailer rating and reviews' }).getByText(/\d[\d,]+ reviews/)).toBeVisible();
  const photo = dossierCard.locator('img');
  await photo.scrollIntoViewIfNeeded();
  await expect.poll(() => photo.evaluate(img => img.complete && img.naturalWidth > 0), { timeout: 10_000 }).toBe(true);
  expect(await photo.evaluate(img => getComputedStyle(img).objectFit)).toBe('contain');
  await assertFits(page, '.studio-filters, .specimen-deck, .alternative-rail, .inspection-panel, .site-header');
  if (info.project.name !== 'narrow-mobile') {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: info.outputPath('aventus-detail.png') });
  }
  const rail = page.locator('.alternative-rail');
  await expect(rail).toHaveCSS('scrollbar-width', 'none');
  await page.getByRole('button', { name: 'Next dupes' }).click();
  await expect.poll(() => rail.evaluate(node => node.scrollLeft)).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Choose another dupe' }).click();
  await expect(dossierCard).toBeFocused();
  await expect(dossierCard).toBeInViewport({ ratio: .9 });
  await page.locator('.breadcrumb').getByRole('link', { name: 'Find dupes' }).click();
  await expect(page.getByRole('textbox', { name: 'Search original fragrances' })).toHaveValue(query);
  expect(errors).toEqual([]);
});

test('combines Baccarat Rouge 540 aliases while keeping the Extrait separate', async ({ page }) => {
  await page.goto('/#/fragrances?q=Baccarat%20Rouge%20540');
  const results = page.locator('.verified-originals > li');
  await expect(results).toHaveCount(2);
  await expect(page.getByRole('link', { name: /Baccarat Rouge 540, Eau de Parfum, 13 dupe listings/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Baccarat Rouge 540, Extrait de Parfum, 10 dupe listings/ })).toBeVisible();
  await page.goto('/#/catalog/ref-091ef5149600e6c3cb17a33c?q=Baccarat');
  await expect(page).toHaveURL(/#\/catalog\/baccarat-rouge-540\?q=Baccarat$/);
  await expect(page.getByRole('tab')).toHaveCount(13);
  await expect(page.getByText('12 listings name this fragrance without specifying the edition.')).toBeVisible();
  await page.getByRole('tab', { name: /View Ambery Saffron by Dossier/ }).click();
  await expect(page.getByRole('tabpanel').getByText(/Baccarat Rouge 540 · Edition unspecified/)).toBeVisible();
  await page.goto('/#/catalog/baccarat-rouge-540-extrait');
  await expect(page.getByRole('tab')).toHaveCount(10);
  await expect(page.getByRole('tab', { name: /View Ambery Saffron by Dossier/ })).toHaveCount(0);
});

test('opens the same Imagination listings from Home and the catalog', async ({ page }) => {
  await page.goto('/#/');
  const homeCard = page.locator('.index-card').filter({ has: page.getByRole('heading', { name: 'Imagination', exact: true }) });
  await homeCard.click();
  const cards = page.getByRole('tablist', { name: 'Choose a dupe' }).getByRole('tab');
  await expect(cards).toHaveCount(13);
  const homeListings = await cards.evaluateAll(tabs => tabs.map(tab => tab.getAttribute('aria-label')));
  await page.goto('/#/fragrances?q=Louis%20Vuitton%20Imagination');
  await page.locator('.verified-original[href^="#/catalog/imagination?"]').click();
  await expect(cards).toHaveCount(13);
  expect(await cards.evaluateAll(tabs => tabs.map(tab => tab.getAttribute('aria-label')))).toEqual(homeListings);
});

test('loads the original and first dupe photos directly from Dube', async ({ page }) => {
  await page.goto('/#/fragrance/aventus');
  await expect(page).toHaveTitle(/^DupeFragrance\b/);
  const logo = page.getByRole('link', { name: 'DupeFragrance home' }).getByRole('img', { name: 'DupeFragrance' });
  const wordmark = await page.request.get(await logo.getAttribute('src'));
  expect(await wordmark.text()).toContain('<title>DupeFragrance</title>');
  const photos = page.locator('.original-specimen img, .alternative-tab:nth-child(-n+3) img');
  await expect(photos).toHaveCount(4);
  for (const photo of await photos.all()) {
    await expect(photo).toHaveAttribute('src', /^\/images\/catalog\/[a-f0-9]{24}\.webp$/);
    await expect.poll(() => photo.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    const response = await page.request.get(await photo.getAttribute('src'));
    expect(response.headers()['cache-control']).toContain('immutable');
  }
});

test('shows the official Silver Mountain Water bottle and selected dupe reviews', async ({ page }) => {
  await page.goto('/#/fragrances?q=Silver%20Mountain%20Water');
  await page.getByRole('link', { name: /Creed Silver Mountain Water/ }).click();
  const bottle = page.locator('.original-specimen').getByRole('img', { name: 'Creed Silver Mountain Water' });
  await expect.poll(() => bottle.evaluate(img => img.complete && img.naturalWidth > 0), { timeout: 10_000 }).toBe(true);
  const selected = page.getByRole('tab', { name: 'View Musky Green Tea by Dossier' });
  await selected.click();
  const details = page.getByRole('tabpanel');
  await expect(details.getByRole('region', { name: 'Retailer rating and reviews' }).getByText(/\d[\d,]+ reviews/)).toBeVisible();
  const notes = details.getByRole('region', { name: 'Fragrance notes' }).getByText('Bergamot', { exact: true });
  await expect(notes).toBeVisible();
  expect(await notes.evaluate(note => getComputedStyle(note).fontFamily)).toMatch(/Bodoni Moda/);
});

test('paginates correctly and avoids wide queries on the first typed letter', async ({ page }, info) => {
  let letterRequests = 0;
  page.on('request', req => {
    const url = new URL(req.url());
    if (url.pathname === '/api/catalog/originals' && url.searchParams.get('q') === 's') letterRequests += 1;
  });
  await page.goto('/#/fragrances');
  const first = page.locator('.verified-original').first();
  await expect(first).toBeVisible();
  const previousId = await first.getAttribute('href');
  const pages = page.getByRole('navigation', { name: 'Catalog pages above results' });
  await pages.getByRole('button', { name: 'Next' }).click();
  await expect(pages.getByText('Page 2', { exact: true })).toBeVisible();
  expect(await first.getAttribute('href')).not.toBe(previousId);
  const search = page.getByRole('textbox', { name: 'Search original fragrances' });
  await search.fill('s');
  await expect(page.getByText('Type at least two letters to search.')).toBeVisible();
  await search.fill('Dior Sauvage Elix');
  await expect(page.locator('.verified-original[href^="#/catalog/sauvage-elixir?"]')).toBeVisible();
  expect(letterRequests).toBe(0);
  await assertFits(page, '.verified-original, .explore-search');
  if (info.project.name !== 'narrow-mobile') await page.screenshot({ path: info.outputPath('search.png') });
  await search.fill('zzno-such-fragrance-zz');
  await expect(page.getByText('No originals match this search.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.locator('.verified-originals li')).toHaveCount(24);
});

test('the header search finds an original outside the featured catalog', async ({ page }) => {
  await page.goto('/#/fragrances');
  await page.getByRole('button', { name: 'Search fragrances', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Search fragrances and alternatives' });
  await dialog.getByRole('textbox').fill('Abercrombie 8');
  await dialog.getByRole('link', { name: /Abercrombie.*8/ }).click();
  await expect(page.getByRole('heading', { name: 'Subtly Obsessive' })).toBeVisible();
  await assertFits(page, '.specimen-deck, .inspection-panel, .verified-catalog .breadcrumb');
});

test('the home search suggests database originals and submits to the full result page', async ({ page }) => {
  await page.goto('/#/');
  const search = page.getByRole('textbox', { name: 'Which original fragrance?' });
  await search.fill('Abercrombie 8');
  const suggestions = page.getByRole('group', { name: 'Fragrance suggestions' });
  await expect(suggestions.getByRole('link', { name: /8.*Abercrombie/ })).toBeVisible();
  await search.press('Enter');
  await expect(page.locator('.verified-original').first()).toContainText('Abercrombie');
});

test('failed API requests and broken images have recoverable UI states', async ({ page }) => {
  await page.route(url => url.pathname === '/api/catalog/originals', route => route.fulfill({
    status: 503, contentType: 'application/json', body: '{"error":"catalog_unavailable"}',
  }), { times: 1 });
  await page.goto('/#/fragrances');
  await expect(page.getByText('The catalog is temporarily unavailable.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.verified-originals li')).toHaveCount(24);
  await page.route(url => url.protocol === 'https:' || url.pathname.startsWith('/images/catalog/'),
    route => route.request().resourceType() === 'image' ? route.abort() : route.continue());
  await page.goto('/#/catalog/aventus');
  await expect(page.getByText('Photograph unavailable').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Dupes for Aventus', exact: true })).toBeVisible();
  await assertFits(page, '.specimen-deck, .inspection-panel');
});

test('recovers when a Layer Colognes asset fails to load', async ({ page }) => {
  const layerAsset = /\/assets\/LayerClones-[\w-]+\.js$/;
  await page.route(layerAsset, route => route.fulfill({ status: 503, contentType: 'text/javascript', body: '' }));
  await page.goto('/#/layer-clones');
  await expect(page.getByRole('heading', { name: 'This page couldn’t load.' })).toBeVisible();
  await expect(page.getByRole('banner')).toBeVisible();
  await page.unroute(layerAsset);
  await page.getByRole('button', { name: 'Reload page' }).click();
  await expect(page.getByRole('heading', { name: 'Layer Colognes' })).toBeVisible();
});

test('layers three distinct clones by note and recomputes the blend after removal', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.getByRole('banner')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  if (!await nav.isVisible()) await page.getByRole('button', { name: 'Toggle navigation' }).click();
  await nav.getByRole('link', { name: 'Layer Colognes' }).click();
  await expect(page.getByRole('heading', { name: 'Layer Colognes' })).toBeVisible();
  let firstName;
  for (const slot of ['first', 'second', 'third']) {
    await page.getByRole('button', { name: 'Choose clone for ' + slot + ' layer' }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose a clone' });
    const search = dialog.getByRole('combobox', { name: 'Find clones by note' });
    if (slot === 'first' && info.project.name !== 'desktop') {
      const results = dialog.getByRole('region', { name: 'Clone results' });
      await expect(results.locator('.layer-results button').first()).toBeVisible();
      const before = await search.boundingBox();
      const pageScroll = await page.evaluate(() => window.scrollY);
      await results.evaluate(element => { element.scrollTop = element.scrollHeight; });
      expect(await results.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      expect(await search.boundingBox()).toEqual(before);
      expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
      await expect(search).toHaveCSS('font-size', '16px');
    }
    await search.fill('vanil');
    await dialog.getByRole('option', { name: 'Vanilla', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: /clones with vanilla/i })).toBeVisible();
    const rows = dialog.locator('.layer-results button');
    if (slot === 'first') firstName = await rows.first().locator('strong').innerText();
    else await expect(rows.first()).toBeDisabled();
    await rows.filter({ hasText: 'Add +' }).first().click();
    await expect(dialog).toHaveCount(0);
  }
  await expect(page.getByText('3 of 3 layers')).toBeVisible();
  await expect(page.getByRole('button', { name: /Choose clone for/ })).toHaveCount(0);
  await expect(page.getByText(/Layer up to 3 colognes/)).toBeVisible();
  await expect(page.getByRole('link', { name: /image credits/i })).toHaveCount(0);
  const map = page.getByRole('region', { name: 'Scent map' });
  const sweet = map.getByRole('row', { name: /^Sweet / }).getByRole('button').first();
  await sweet.click();
  await expect(map.locator('.map-detail h3')).toHaveText('Sweet');
  await map.getByRole('button', { name: 'By cologne' }).click();
  await expect(map.getByRole('columnheader', { name: firstName, exact: true })).toBeVisible();
  await sweet.click();
  await expect(map.locator('.map-detail img').first()).toBeVisible();
  await map.getByRole('button', { name: 'By stage' }).click();
  await sweet.click();
  if (info.project.name === 'desktop') {
    for (const width of [761, 975, 976, 1024, 1181, 1366, 1641, 1920, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await assertFits(page, '.site-header nav, .header-actions, .layer-card, .layer-profile');
    }
  }
  await assertFits(page, '.layer-slots, .layer-card, .layer-profile, .site-header');
  if (info.project.name !== 'desktop') {
    const cards = page.locator('.layer-card');
    const first = await cards.nth(0).boundingBox();
    const second = await cards.nth(1).boundingBox();
    expect(second?.y).toBeGreaterThan(first.y + first.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
  }
  await map.screenshot({ path: info.outputPath('scent-map.png'), animations: 'disabled' });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(page.getByRole('heading', { name: 'Layer Colognes', exact: true })).toBeInViewport();
  await page.screenshot({path: info.outputPath('layer-clones.png'), fullPage: true, animations: 'disabled'});
  await page.getByRole('button', { name: 'Remove ' + firstName, exact: true }).click();
  await expect(page.getByText('2 of 3 layers')).toBeVisible();
  await expect(page.locator('.layer-legend li')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Choose clone for first layer' })).toBeVisible();
});

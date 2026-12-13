const { test, expect } = require('@playwright/test');

const MEASUREMENT_ID = 'G-1TJMKDNQR8';
const STORAGE_KEY = 'gracz_cookie_consent_v1';

async function installControlledGaRoutes(page, counters) {
  await page.route('https://www.googletagmanager.com/gtag/js**', async route => {
    counters.loader += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: [
        'window.__gccGoogleLoaderStub = true;',
        'window.__gccGtagCalls = [];',
        'window.gtag = function () {',
        '  var args = Array.prototype.slice.call(arguments);',
        '  window.__gccGtagCalls.push(args);',
        "  if (args[0] === 'config' && args[1] === 'G-1TJMKDNQR8' && args[2] && args[2].send_page_view === true) {",
        "    fetch('https://www.google-analytics.com/g/collect?v=2&tid=G-1TJMKDNQR8&en=page_view', { method: 'POST', keepalive: true }).catch(function () {});",
        '  }',
        '};'
      ].join('\n')
    });
  });

  await page.route('https://www.google-analytics.com/g/collect**', async route => {
    counters.collect += 1;
    counters.collectUrls.push(route.request().url());
    await route.fulfill({ status: 204, body: '' });
  });
}

async function savedChoice(page) {
  return page.evaluate(key => {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw).value : null;
  }, STORAGE_KEY);
}

test('GA is denied before consent, remains blocked after reject, persists accept, and stops after withdrawal', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const counters = { loader: 0, collect: 0, collectUrls: [] };
  await installControlledGaRoutes(page, counters);

  await page.goto('/');
  await expect(page.locator('#gracz-cookie-consent')).toBeVisible();

  await page.waitForTimeout(700);
  expect(counters.loader).toBe(0);
  expect(counters.collect).toBe(0);
  expect(await page.evaluate(() => window.dataLayer.some(entry => {
    const args = Array.from(entry);
    return args[0] === 'consent' &&
      args[1] === 'default' &&
      args[2] &&
      args[2].analytics_storage === 'denied';
  }))).toBe(true);

  await page.getByRole('button', { name: 'Odrzuć wszystko' }).click();
  await expect.poll(() => savedChoice(page)).toBe('denied');
  await page.waitForTimeout(250);
  expect(counters.loader).toBe(0);
  expect(counters.collect).toBe(0);

  await page.reload();
  await page.waitForTimeout(700);
  expect(counters.loader).toBe(0);
  expect(counters.collect).toBe(0);
  expect(await savedChoice(page)).toBe('denied');

  await page.getByRole('button', { name: 'Ustawienia cookies' }).click();
  await page.getByRole('button', { name: 'Akceptuj analitykę' }).click();
  await expect.poll(() => counters.loader).toBe(1);
  await expect.poll(() => counters.collect).toBe(1);
  expect(await savedChoice(page)).toBe('analytics');
  expect(counters.collectUrls[0]).toContain('tid=' + MEASUREMENT_ID);
  expect(counters.collectUrls[0]).toContain('en=page_view');

  await page.reload();
  await expect.poll(() => counters.loader).toBe(2);
  await expect.poll(() => counters.collect).toBe(2);
  expect(await savedChoice(page)).toBe('analytics');

  await page.getByRole('button', { name: 'Ustawienia cookies' }).click();
  const navigation = page.waitForEvent('framenavigated', frame => frame === page.mainFrame());
  await page.getByRole('button', { name: 'Odrzuć wszystko' }).click();
  await navigation;
  await page.waitForLoadState('domcontentloaded');

  await expect.poll(() => savedChoice(page)).toBe('denied');
  await page.waitForTimeout(700);
  expect(counters.loader).toBe(2);
  expect(counters.collect).toBe(2);
  expect(await page.evaluate(id => window['ga-disable-' + id], MEASUREMENT_ID)).toBe(true);

  await context.close();
});

test('Reject and accept choices have equal visual prominence', async ({ page }) => {
  await page.goto('/');
  const reject = page.getByRole('button', { name: 'Odrzuć wszystko' });
  const accept = page.getByRole('button', { name: 'Akceptuj analitykę' });
  await expect(reject).toBeVisible();
  await expect(accept).toBeVisible();

  const style = locator => locator.evaluate(el => {
    const s = getComputedStyle(el);
    return {
      backgroundImage: s.backgroundImage,
      backgroundColor: s.backgroundColor,
      borderTopColor: s.borderTopColor,
      borderTopWidth: s.borderTopWidth,
      color: s.color,
      fontWeight: s.fontWeight,
      minHeight: s.minHeight,
      opacity: s.opacity
    };
  });

  const [rejectStyle, acceptStyle, rejectBox, acceptBox] = await Promise.all([
    style(reject), style(accept), reject.boundingBox(), accept.boundingBox()
  ]);
  expect(rejectStyle).toEqual(acceptStyle);
  expect(rejectBox).not.toBeNull();
  expect(acceptBox).not.toBeNull();
  expect(Math.abs(rejectBox.width - acceptBox.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(rejectBox.height - acceptBox.height)).toBeLessThanOrEqual(1);
});


/* Regression for the dynamically enhanced footer: the consent checkbox and
 * pending API status add rows after the page's static desktop grid is built.
 * No provider request or production email is sent by this geometry test. */
for (const viewport of [
  { width: 1649, height: 900 },
  { width: 1280, height: 800 },
  { width: 375, height: 667 }
]) {
  test('Homepage footer newsletter progress does not overlap legal links at ' + viewport.width + 'px', async ({ browser }) => {
    const context = await browser.newContext({ viewport });
    try {
      const page = await context.newPage();
      // Mobile root redirects; retain legacy footer coverage on its explicit HTML route.
      await page.goto(viewport.width <= 680 ? '/index.html' : '/');

      const form = page.locator('.site-footer form[data-newsletter]');
      await expect(form).toHaveClass(/footer-newsletter-live/);

      // F-02 public maintenance: geometry must fit a visible error and withdrawal
      // information, never an artificial "sending" progress state.
      await expect(form.locator('button[type="submit"]')).toBeDisabled();
      await expect(form.locator('[data-footer-newsletter-status]')).toContainText('tymczasowo niedostępne');

      const result = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const status = document.querySelector('.site-footer .footer-newsletter-status');
        const progress = status.getBoundingClientRect();
        const consent = rect('.site-footer .footer-newsletter-consent');
        const grid = rect('.site-footer .footer-grid');
        const legal = rect('.site-footer .footer-bottom');
        return {
          progressBottom: progress.bottom,
          consentBottom: consent.bottom,
          gridBottom: grid.bottom,
          legalTop: legal.top,
          progressVisible: progress.height > 0,
          progressColor: getComputedStyle(status).color
        };
      });
      expect(result.progressVisible).toBe(true);
      expect(result.progressColor).toBe('rgb(255, 141, 151)');
      expect(result.progressBottom).toBeLessThanOrEqual(result.legalTop - 2);
      expect(result.consentBottom).toBeLessThanOrEqual(result.legalTop - 2);
      expect(result.gridBottom).toBeLessThanOrEqual(result.legalTop + 1);
    } finally {
      await context.close();
    }
  });
}


// Exercise the real homepage redirect without requiring the external Render service in CI.
const MOBILE_PORTAL_URL = 'https://gracz-next-mobile-panel.onrender.com/portal/mobile-home-original-bots.html';

for (const width of [320, 390, 680, 681]) {
  test('Mobile homepage redirect boundary at ' + width + 'px', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 844 } });
    try {
      const page = await context.newPage();
      let navigations = 0;
      await page.route(MOBILE_PORTAL_URL, async route => {
        if (route.request().isNavigationRequest()) navigations += 1;
        await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Mobile portal route test</title>' });
      });
      const root = new URL('/', 'http://127.0.0.1:4173').href;
      await page.goto('/', { waitUntil: 'commit' });
      if (width <= 680) {
        await expect(page).toHaveURL(MOBILE_PORTAL_URL, { timeout: 10000 });
        await expect(page).toHaveTitle('Mobile portal route test');
        expect(navigations).toBe(1);
      } else {
        await page.waitForLoadState('domcontentloaded');
        await expect(page.locator('#hero-title')).toBeVisible();
        await expect(page).toHaveURL(root);
        expect(navigations).toBe(0);
      }
    } finally {
      await context.close();
    }
  });
}

test('Mobile visit from search shows a visible handoff while the portal response is pending', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const root = 'http://127.0.0.1:4173/';
  const search = 'https://www.google.com/search?q=gracz.pl';
  const frames = [];
  let releasePortal;
  const pendingResponse = new Promise(resolve => { releasePortal = resolve; });

  try {
    await page.exposeFunction('recordMobileFrame', frame => frames.push(frame));
    await page.addInitScript(homepage => {
      if (location.href !== homepage) return;
      function recordFrame() {
        const status = document.querySelector('.mobile-entry-status');
        const legacy = document.querySelector('.site-header');
        if (status || legacy) window.recordMobileFrame({
          status: status?.querySelector('[role="status"]')?.textContent,
          linkVisible: Boolean(status?.querySelector('a')?.getClientRects().length),
          legacyVisible: Boolean(legacy?.getClientRects().length),
          referrer: document.referrer,
        });
        requestAnimationFrame(recordFrame);
      }
      requestAnimationFrame(recordFrame);
    }, root);
    await page.route(search, route => route.fulfill({ contentType: 'text/html',
      body: `<meta name="referrer" content="origin"><a href="${root}">GRACZ.PL</a>` }));
    await page.route(MOBILE_PORTAL_URL, async route => {
      await pendingResponse;
      await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Mobile portal</title>' });
    });
    await page.goto(search);
    const portalRequested = page.waitForRequest(MOBILE_PORTAL_URL);
    await page.getByRole('link', { name: 'GRACZ.PL' }).click({ noWaitAfter: true });
    await portalRequested;

    await expect.poll(() => frames).toContainEqual({
      status: 'Otwieramy mobilny portal GRACZ.PL…',
      linkVisible: true,
      legacyVisible: false,
      referrer: 'https://www.google.com/',
    });
    expect(frames.some(frame => frame.legacyVisible)).toBe(false);

    releasePortal();
    await expect(page).toHaveURL(MOBILE_PORTAL_URL);
  } finally {
    releasePortal();
    await context.close();
  }
});

test('Mobile explicit legacy homepage does not redirect and still offers consent choices', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.route(MOBILE_PORTAL_URL, route => route.abort());
    await page.goto('/index.html');
    await expect(page).toHaveURL(/\/index\.html$/);
    await expect(page.getByRole('button', { name: 'Odrzuć wszystko' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Akceptuj analitykę' })).toBeVisible();
  } finally {
    await context.close();
  }
});

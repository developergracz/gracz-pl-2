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


for (const width of [320, 390, 680, 681]) {
  test('Direct homepage at ' + width + 'px', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 844 } });
    try {
      const page = await context.newPage();
      const documents = [];
      page.on('request', request => {
        if (request.isNavigationRequest()) documents.push(request.url());
      });
      const root = 'http://127.0.0.1:4173/';
      await page.goto(root);
      if (width <= 680) {
        const mobile = page.locator('#next-mobile-home');
        await expect(mobile.getByRole('heading', { name: 'Zostań najlepszym graczem' })).toBeVisible();
        await expect(mobile.locator('header.site')).toHaveCSS('background-color', 'rgb(0, 59, 64)');
        const reject = page.getByRole('button', { name: 'Odrzuć wszystko' });
        await expect(reject).toBeVisible();
        await reject.click();
        await expect(page.locator('#gracz-cookie-consent')).toBeHidden();
        await expect(mobile.locator('dialog.account-dialog')).toBeAttached();
        for (const [view, name, notice] of [
          ['login', 'Logowanie', 'Logowanie jest jeszcze nieaktywne.'],
          ['register', 'Rejestracja', 'Rejestracja jest jeszcze nieaktywna.'],
        ]) {
          const trigger = mobile.getByRole('link', { name, exact: true });
          await expect(trigger).toHaveAttribute('href', '#account-' + view);
          await trigger.click();
          const dialog = mobile.locator('dialog.account-dialog');
          await expect(dialog).toBeVisible();
          await expect(dialog.locator('#account-status')).toContainText(notice);
          await expect(dialog.locator('[data-action="' + view + '"] button[type="submit"]')).toBeDisabled();
          await expect(page).toHaveURL(root);
          await dialog.locator('.dialog-close').click();
          await expect(dialog).toBeHidden();
        }
        await page.evaluate(() => { localStorage.setItem('graczSearchZoomR3','145'); localStorage.setItem('graczSearchResultsZoomR3','145'); });
        const menu = mobile.locator('#home-menu');
        await menu.locator(':scope > summary').click();
        const menuNav=menu.locator('nav.header-popover');
        await expect(menuNav).toBeVisible();
        const menuItems=menuNav.locator(':scope > a');
        expect(await menuItems.allTextContents()).toEqual(["Mój panel","Gry","Moje partie","Znajomi","Wiadomości","Powiadomienia","Turnieje","Rankingi","Profil","Ustawienia","Portfel żetonów","Wyszukiwarka","Poradniki i zasady","Pomoc w zasadach gier","O GRACZ.PL","Newsletter"]);
        await expect(menuNav.locator('a.menu-priority')).toHaveCount(1);
        await expect(menuNav.locator('a.menu-button')).toHaveCount(16);
        await expect(menuItems.first()).toHaveCSS('background-color','rgb(169, 221, 255)');
        const buttonStyle=el=>{
          const s=getComputedStyle(el);
          return Object.fromEntries(['backgroundColor','borderRadius','borderColor','boxShadow','fontWeight','color'].map(k=>[k,s[k]]));
        };
        expect(await menuItems.first().evaluate(buttonStyle)).toEqual(await mobile.locator('.intro-row .quick-start-link').evaluate(buttonStyle));
        await expect(menuItems.first()).toHaveCSS('font-size','16px');
        await expect(menuItems.nth(1)).toHaveCSS('font-size','16px');
        await expect(menuItems.nth(1)).toHaveCSS('font-weight','800');
        const createTableColor=await mobile.locator('.intro-row .create-table-link').evaluate(el=>getComputedStyle(el).backgroundColor);
        await expect(menuNav.locator('a.menu-games')).toHaveCount(1);
        await expect(menuItems.nth(1)).toHaveCSS('background-color',createTableColor);
        for(const link of await menuNav.locator('a.menu-button:not(.menu-priority):not(.menu-games)').all()){
          await expect(link).toHaveCSS('background-color','rgb(255, 255, 255)');
          await expect(link).toHaveCSS('border-radius','8px');
          expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
        }
        const firstButton=await menuItems.first().boundingBox();
        const secondButton=await menuItems.nth(1).boundingBox();
        const thirdButton=await menuItems.nth(2).boundingBox();
        expect(firstButton.y).toBe(secondButton.y);
        expect(secondButton.x).toBeGreaterThan(firstButton.x+firstButton.width);
        expect(thirdButton.y).toBeGreaterThan(firstButton.y+firstButton.height);
        expect(firstButton.width).toBeCloseTo(secondButton.width,0);
        expect(firstButton.width).toBeCloseTo(thirdButton.width,0);
        expect(secondButton.x-firstButton.x-firstButton.width).toBeCloseTo(8,0);
        expect(firstButton.width).toBeLessThan(180);
        // A normally white control turns gold only while pressed.
        const secondaryButton=menuItems.nth(2);
        await secondaryButton.evaluate(el=>el.addEventListener('click',event=>event.preventDefault(),{once:true}));
        await page.mouse.move(thirdButton.x+thirdButton.width/2,thirdButton.y+thirdButton.height/2);
        await page.mouse.down();
        try {
          await expect(secondaryButton).toHaveCSS('background-color',createTableColor);
          await expect(menuItems.nth(1)).toHaveCSS('background-color',createTableColor);
          await expect(menuItems.first()).toHaveCSS('background-color','rgb(169, 221, 255)');
        } finally {
          await page.mouse.up();
        }
        await expect(secondaryButton).toHaveCSS('background-color','rgb(255, 255, 255)');
        await expect(menuItems.nth(1)).toHaveCSS('background-color',createTableColor);
        await expect(page).toHaveURL(root);
        // Dispatch touch events on the original contact target, as browsers do
        // during a gesture. Hit-testing must follow the moving coordinates.
        await expect(mobile.locator('dialog.chat-dialog')).toBeAttached();
        const touch = async (type, box) => menuItems.first().evaluate((el, {type, box}) => {
          const event = new Event(type, {bubbles:true, composed:true, cancelable:true});
          const point = {identifier:7,clientX:box.x+box.width/2,clientY:box.y+box.height/2};
          Object.defineProperty(event,'touches',{value:type==='touchend'||type==='touchcancel'?[]:[point]});
          return el.dispatchEvent(event);
        }, {type, box});
        const pink='rgb(255, 196, 201)';
        await touch('touchstart',firstButton);
        await expect(menuItems.first()).toHaveCSS('background-color',pink);
        await touch('touchmove',secondButton);
        await expect(menuItems.nth(1)).toHaveCSS('background-color',pink);
        await expect(menuItems.first()).toHaveCSS('background-color','rgb(169, 221, 255)');
        await touch('touchmove',thirdButton);
        await expect(secondaryButton).toHaveCSS('background-color',pink);
        await expect(menuItems.nth(1)).toHaveCSS('background-color',createTableColor);
        expect(await touch('touchend',thirdButton)).toBe(false);
        await expect(menuNav.locator('[data-menu-touch]')).toHaveCount(0);
        await expect(secondaryButton).toHaveCSS('background-color','rgb(255, 255, 255)');
        await touch('touchstart',firstButton);
        expect(await touch('touchend',firstButton)).toBe(true);
        await touch('touchstart',firstButton);
        await touch('touchcancel',firstButton);
        await expect(menuNav.locator('[data-menu-touch]')).toHaveCount(0);
        await expect(page).toHaveURL(root);
        await expect(menuItems.first()).toHaveAttribute('href','https://gracz-next-mobile-panel.onrender.com/panel-gracza/#start');
        await expect(menuItems.first()).toBeInViewport();
        await expect(menuNav).toHaveCSS('background-color','rgb(255, 255, 255)');
        const checkMenuBottom=async height=>{
          const rect=await menuNav.boundingBox();
          expect(rect.y+rect.height).toBeGreaterThanOrEqual(height-1);
          expect(rect.y+rect.height).toBeLessThanOrEqual(height+1);
          expect(rect.y).toBeGreaterThanOrEqual(44);
          expect(rect.x).toBeLessThanOrEqual(1);
          expect(rect.x+rect.width).toBeGreaterThanOrEqual(width-1);
          const coverage=await menuNav.evaluate(el=>{
            const root=el.getRootNode();
            const r=el.getBoundingClientRect();
            const y=Math.min(innerHeight-2,r.bottom-2);
            const points=[[2,y],[innerWidth/2,y],[innerWidth-2,y],[2,r.top+20],[innerWidth-2,r.top+20]];
            return points.every(([x,y])=>el.contains(root.elementFromPoint(x,y)));
          });
          expect(coverage).toBe(true);
          await expect(menuItems.nth(1)).toHaveCSS('background-color',createTableColor);
        };
        const checkHiddenGame=async()=>{
          await expect(mobile.locator('.card[data-game="warcaby"] .console')).toBeHidden();
          await expect(mobile.locator('.card[data-game="warcaby"] .board')).toBeHidden();
          await expect(mobile.locator('header.site ~ main')).toHaveCSS('visibility','hidden');
        };
        await checkMenuBottom(844);
        await checkHiddenGame();
        await page.setViewportSize({width,height:568});
        await checkMenuBottom(568);
        await checkHiddenGame();
        await menuItems.last().scrollIntoViewIfNeeded();
        await expect(menuItems.last()).toBeInViewport();
        await menuNav.evaluate(el=>{el.scrollTop=0;});
        await page.setViewportSize({width,height:844});
        await expect(menuItems.first()).toBeInViewport();
        await menu.locator(':scope > summary').click();
        await expect(menuNav).toBeHidden();
        await expect(mobile.locator('.card[data-game="warcaby"] .console')).toBeVisible();
        const search = mobile.locator('#home-search');
        await expect(search.locator('a[href="/szukaj/"]')).toHaveCount(0);
        await menu.locator(':scope > summary').click();
        await expect(menuItems.filter({hasText:'Profil'})).toHaveAttribute('href','https://gracz-next-mobile-panel.onrender.com/panel-gracza/#profil');
        const searchMenuLink=menuNav.locator('[data-menu-search]');
        await expect(searchMenuLink).toHaveAttribute('href','/?mobile-search=1');
        await searchMenuLink.click();
        await expect(menuNav).toBeHidden();
        await expect(search).toHaveAttribute('open','');
        await expect(page).toHaveURL(root);
        await checkHiddenGame();
        const query = search.getByRole('searchbox');
        const panel = search.locator('.mobile-search-r3');
        await expect(query).toBeVisible();
        await expect(panel).toHaveAttribute('data-search-zoom','100');
        await expect(panel).toHaveAttribute('data-search-corpus-state','ready',{timeout:20000});
        const searchPopover=search.locator(':scope > .header-popover');
        const checkSearchCoverage=async height=>{
          await checkHiddenGame();
          await expect(searchPopover).toHaveCSS('background-color','rgb(255, 255, 255)');
          await expect.poll(async()=>{
            const r=await searchPopover.boundingBox();
            return Math.abs(height-r.y-r.height);
          }).toBeLessThanOrEqual(10);
        };
        await checkSearchCoverage(844);
        await page.setViewportSize({width,height:568});
        await checkSearchCoverage(568);
        await page.setViewportSize({width,height:844});
        await checkSearchCoverage(844);
        for (const [phrase, href] of [['newsletter','/newsletter/'],['szybki start','/szybki-start/'],['utwórz stół','https://graj.gracz.pl/nowy-stol/']]) {
          await query.fill(phrase);
          await expect(panel.locator('[data-search-results] a[href="'+href+'"]').first()).toBeVisible();
        }
        const settings=panel.locator('.mobile-r3-settings');
        await expect(settings).not.toHaveAttribute('open','');
        await expect(panel.locator('[data-search-zoom-in]')).toBeHidden();
        await expect(panel.locator('.gracz-search__box > svg')).toHaveCount(0);
        await query.click();
        await expect(query).toHaveCSS('outline-style','none');
        await expect(query).toHaveCSS('box-shadow','none');
        await expect(query).toHaveAttribute('enterkeyhint','search');
        // Each game advertised on the homepage must have an indexed result.
        for (const [phrase, href] of [
          ['szachy', 'https://gracz-next-mobile-panel.onrender.com/gry/szachy/lokalnie/?mode=bot'],
          ['chess', 'https://gracz-next-mobile-panel.onrender.com/gry/szachy/lokalnie/?mode=bot'],
          ['@szachy', 'https://gracz-next-mobile-panel.onrender.com/gry/szachy/lokalnie/?mode=bot'],
          ['gomoku', '/gry/gomoku/'],
          ['tysiąc', '/gry/tysiac/'],
          ['poker', '/gry/poker-treningowy/'],
        ]) {
          await query.fill(phrase);
          await expect(panel.locator('[data-search-results] a[href="'+href+'"]').first()).toBeVisible();
        }
        await query.fill('szachy');
        await expect(panel.locator('[data-search-status]')).toContainText(/Znaleziono [1-9]/);
        await panel.locator('[data-search-filter="gry"]').click();
        await expect(panel.locator('[data-search-results] a[href="https://gracz-next-mobile-panel.onrender.com/gry/szachy/lokalnie/?mode=bot"]').first()).toBeVisible();
        await panel.locator('[data-search-filter="all"]').click();
        await query.fill('warcaby');
        await query.press('Enter');
        await expect(page).toHaveURL(root);
        await expect(query).not.toBeFocused();
        await expect(panel.locator('[data-search-status]')).toContainText(/Znaleziono [1-9]/);
        const firstResult=panel.locator('[data-search-result]').first();
        await expect(panel.locator('[data-search-results] a[href^="/gry/warcaby/"]').first()).toBeVisible();
        await expect(firstResult).toBeInViewport({ratio:0.5});
        await expect(firstResult.locator('svg.mobile-r3-art use')).toHaveAttribute('href', /search-art\.svg/);
        await expect(panel.locator('.mobile-r3-submit')).toHaveCSS('background-color','rgb(169, 221, 255)');
        await expect(firstResult).toHaveCSS('background-color','rgb(255, 255, 255)');
        const thumbnailBox=await firstResult.locator('svg.mobile-r3-art').boundingBox();
        expect(thumbnailBox.width).toBeGreaterThanOrEqual(60);
        const artResponse=await page.request.get(root+'assets/next-mobile-home/search-art.svg');
        expect(artResponse.ok()).toBe(true);
        await expect(panel.locator('svg.mobile-r3-hero-art use')).toHaveAttribute('href', /search-art\.svg\?v=2#hero$/);
        const sprite=await artResponse.text();
        for(const id of ['szachy','chess-guide','clock','hero']) expect(sprite).toContain('id="'+id+'"');
        const ruleArt=panel.locator('[data-search-result] svg.mobile-r3-art use[href$="#guide"]');
        await expect(ruleArt.first()).toBeAttached();
        await page.screenshot({path:'test-results/home-r4/search-compact-'+width+'.png'});
        await settings.locator(':scope > summary').click();
        await panel.locator('[data-mobile-search-game]').selectOption('warcaby');
        await expect(panel.locator('[data-mobile-search-game]')).toHaveValue('warcaby');
        await panel.locator('[data-search-filter="zasady"]').click();
        await expect(panel.locator('[data-search-filter="zasady"]')).toHaveAttribute('aria-pressed','true');
        await panel.locator('[data-search-sort]').selectOption('title');
        await expect(panel.locator('[data-search-sort]')).toHaveValue('title');
        await settings.locator(':scope > summary').click();
        await query.fill('warcabyy');
        const insights=panel.locator('.mobile-r3-insights');
        await insights.locator(':scope > summary').click();
        await expect(panel.locator('[data-search-suggestions]')).toContainText('Czy chodziło Ci o:');
        await query.fill('jak grać w warcaby?');
        await expect(panel.locator('[data-search-smart]')).toContainText('R3 Smart');
        await insights.locator(':scope > summary').click();
        await settings.locator(':scope > summary').click();
        await panel.locator('[data-search-zoom-in]').click();
        await expect(panel).toHaveAttribute('data-search-zoom','115');
        await panel.locator('[data-search-zoom-reset]').click();
        await expect(panel).toHaveAttribute('data-search-zoom','100');
        await panel.locator('[data-search-fullscreen]').click();
        await expect(panel).toHaveClass(/is-search-fullscreen/);
        await checkHiddenGame();
        await panel.locator('[data-search-results-window]').click();
        const resultsWindow=mobile.locator('dialog.mobile-search-results[open]');
        await expect(resultsWindow).toBeVisible();
        await resultsWindow.locator('[data-results-zoom-in]').click();
        await expect(resultsWindow).toHaveAttribute('data-results-zoom','115');
        await resultsWindow.locator('[data-results-window-close]').click();
        await expect(resultsWindow).toBeHidden();
        await expect(search).toHaveAttribute('open','');
        await expect(query).toBeVisible();
        await expect(panel).toHaveClass(/is-search-fullscreen/);
        await panel.locator('[data-search-fullscreen]').click();
        await expect(panel).not.toHaveClass(/is-search-fullscreen/);
        await settings.locator(':scope > summary').click();
        expect(await page.evaluate(()=>localStorage.getItem('graczSearchZoomR3'))).toBe('145');
        expect(await page.evaluate(()=>localStorage.getItem('graczSearchResultsZoomR3'))).toBe('145');
        await query.fill('@warcaby zasady');
        await expect(panel.locator('[data-search-command-info]')).toContainText('@warcaby');
        await query.fill('zzzz-nieistniejacy-wynik-93871');
        await expect(panel.locator('[data-search-status]')).toContainText('Brak wyników');
        await panel.locator('[data-search-clear]').click();
        await expect(query).toHaveValue('');
        await panel.locator('[data-search-close]').click();
        await expect(query).toBeHidden();
        await expect(mobile.locator('.card[data-game="warcaby"] .console')).toBeVisible();
        await expect(mobile.locator('.card[data-game="warcaby"] .board')).toBeVisible();
        await search.locator(':scope > summary').click();
        await expect(query).toBeVisible();
        await expect(page).toHaveURL(root);
        await panel.locator('[data-search-close]').click();
        await expect(query).toBeHidden();
        await expect(page.locator('#hero-title')).toBeHidden();
      } else {
        await expect(page.locator('#hero-title')).toBeVisible();
        await expect(page.locator('#next-mobile-home')).toBeHidden();
      }
      await expect(page).toHaveURL(root);
      expect(documents).toEqual([root]);
    } finally {
      await context.close();
    }
  });
}

test('Mobile header keeps all five targets and both labels inside the 57px bar', async ({ page, context }) => {
  const live = process.env.LIVE_MOBILE_HEADER === '1' ? await context.newPage() : null;
  const selector = '#next-mobile-home header.site';
  const bar = page.locator(selector);
  for (const tab of live ? [page, live] : [page]) {
    await tab.setViewportSize({ width: 320, height: 844 });
    const response = await tab.goto(tab === live ? 'https://gracz.pl/' : '/');
    expect(response.status()).toBe(200);
    await expect(tab.locator(selector)).toBeVisible();
    await tab.getByRole('button', { name: 'Odrzuć wszystko' }).click();
  }
  for (const width of [320, 360, 375, 390, 412, 430]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await bar.evaluate(header => {
      const targets = header.querySelectorAll('.logo, .account-shortcut, .header-tools > details > summary');
      return {
        height: header.offsetHeight,
        pageWidth: document.documentElement.scrollWidth,
        targets: Array.from(targets, el => {
          const { left, right, top, bottom } = el.getBoundingClientRect();
          const label = el.querySelector('span');
          const text = label?.getBoundingClientRect();
          const oneLine = !label || text.height < 2 * parseFloat(getComputedStyle(label).lineHeight);
          return {
            left, right, top, bottom,
            fits: el.scrollWidth <= el.clientWidth && oneLine && (!text || (text.left >= left && text.right <= right)),
          };
        }),
      };
    });
    expect(layout.height).toBe(57);
    expect(layout.pageWidth).toBe(width);
    expect(layout.targets).toHaveLength(5);
    let edge = 0;
    for (const target of layout.targets) {
      expect(target.right - target.left).toBeGreaterThanOrEqual(44);
      expect(target.left).toBeGreaterThanOrEqual(edge);
      expect(target.right).toBeLessThanOrEqual(width);
      expect(target.top).toBeGreaterThanOrEqual(0);
      expect(target.bottom).toBeLessThanOrEqual(layout.height);
      expect(target.fits).toBe(true);
      edge = target.right;
    }
    const expected = await bar.screenshot({ path: 'test-results/home-r4/mobile-header-' + width + '.png' });
    if (live) {
      await live.setViewportSize({ width, height: 844 });
      const actual = await live.locator(selector).screenshot({ path: 'test-results/home-r4/live-header-' + width + '.png' });
      expect(actual.equals(expected), 'Production header at ' + width + 'px').toBe(true);
    }
  }
});

test.describe('Sticky mobile header', () => {
  test.use({ isMobile: true, hasTouch: true });

  for (const [width, height] of [[320,720], [360,800], [375,812], [390,844], [412,915], [430,932]]) {
    test(`stays above the boards and keeps controls usable at ${width}px`, async ({ page, browserName }) => {
      await page.setViewportSize({ width, height });
      const response = await page.goto(process.env.LIVE_MOBILE_HEADER === '1' ? 'https://gracz.pl/' : '/');
      expect(response.status()).toBe(200);
      const home = page.locator('#next-mobile-home');
      const bar = home.locator('header.site');
      await page.getByRole('button', { name: 'Odrzuć wszystko' }).click();
      await expect(home.locator('dialog.account-dialog')).toBeAttached();
      await page.evaluate(() => document.fonts.ready);

      // Measure before tapping or taking locator screenshots, which can auto-scroll the page.
      const board = home.locator('.board').first();
      const start = (await board.boundingBox()).y;
      const bottom = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      const middle = Math.round(start);
      expect(bottom).toBeGreaterThan(middle);
      for (const y of [0, 60, middle, bottom, middle]) {
        await page.evaluate(top => window.scrollTo(0, top), y);
        await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const bounds = await bar.evaluate(el => el.getBoundingClientRect().toJSON());
        expect(bounds).toMatchObject({ x: 0, y: 0, width, height: 57 });
        expect((await board.boundingBox()).y).toBeCloseTo(start - y, 0);
        expect(await bar.evaluate(el => {
          const root = el.getRootNode();
          return [12, innerWidth / 2, innerWidth - 12].every(x => el.contains(root.elementFromPoint(x, 28)));
        })).toBe(true);
      }
      await page.screenshot({ path: `test-results/home-r4/sticky-${browserName}-${width}.png` });
      for (const view of ['login', 'register']) {
        await bar.locator(`[data-account-open="${view}"]`).tap();
        const dialog = home.locator('dialog.account-dialog:modal');
        await expect(dialog.locator(`[data-view="${view}"]`)).toBeVisible();
        await dialog.locator('.dialog-close').tap();
        await expect(dialog).toHaveCount(0);
      }
      await bar.locator('#home-menu > summary').tap();
      await expect(bar.locator('#home-menu nav')).toBeInViewport();
      await expect(home.locator('main')).toBeHidden();
      await bar.locator('[data-menu-search]').tap();
      await expect(bar.locator('#home-menu')).toHaveJSProperty('open', false);
      await expect(bar.locator('#home-search')).toHaveJSProperty('open', true);
      const search = bar.getByRole('searchbox');
      await expect(search).toBeInViewport();
      await bar.locator('#home-search > summary').tap();
      await expect(search).toBeHidden();
      await expect(bar.locator('.header-tools > details[open]')).toHaveCount(0);
      await expect(home.locator('main')).toBeVisible();
      await expect(board).toBeVisible();
      expect(await page.evaluate(() => scrollY)).toBeCloseTo(middle, 0);
      expect((await bar.boundingBox()).y).toBe(0);

      // The four original links stay docked, including at the bottom of the page.
      const row = home.locator('.intro-row');
      await expect(row.locator('a')).toHaveCount(4);
      await expect.poll(async () => (await row.boundingBox()).y).toBe(57);
      await page.evaluate(top => window.scrollTo(0, top), bottom);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(bottom, 0);
      await expect.poll(async () => (await row.boundingBox()).y).toBe(57);
      await page.evaluate(top => window.scrollTo(0, top), middle);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(middle, 0);
      const swipe = (dy, dx = 0) => row.locator('a').first().evaluate((el, {dy, dx}) => {
        const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        const send = (type, px, py) => {
          const event = new Event(type, {bubbles:true, cancelable:true, composed:true});
          const t = {identifier:1, clientX:px, clientY:py};
          Object.defineProperties(event, {
            touches:{value:type === 'touchend' ? [] : [t]},
            changedTouches:{value:[t]}
          });
          return el.dispatchEvent(event);
        };
        send('touchstart', x, y);
        send('touchmove', x+dx, y+dy);
        return send('touchend', x+dx, y+dy);
      }, {dy,dx});
      const originalBoardY = (await board.boundingBox()).y;
      expect(await swipe(-40)).toBe(false);
      await expect(bar).toBeHidden();
      await expect.poll(async () => (await row.boundingBox()).y).toBe(0);
      expect((await board.boundingBox()).y).toBeCloseTo(originalBoardY, 0);
      expect(await page.evaluate(() => scrollY)).toBeCloseTo(middle, 0);
      expect(await swipe(2, 45)).toBe(false);
      await expect(bar).toBeHidden();
      expect(await swipe(40)).toBe(false);
      await expect(bar).toBeVisible();
      await expect.poll(async () => (await row.boundingBox()).y).toBe(57);
      expect(await swipe(-40)).toBe(false);
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await expect(bar).toBeVisible();
      await expect.poll(async () => (await row.boundingBox()).y).toBeGreaterThan(57);
      await page.route('https://graj.gracz.pl/panel-gracza/', route => route.fulfill({ contentType: 'text/html', body: '<title>Stoły</title>' }));
      await row.locator('.quick-start-link').tap();
      await expect(page).toHaveURL('https://graj.gracz.pl/panel-gracza/#stoly');
    });
  }
});


// Run in the existing Chromium and WebKit mobile gate. Pause the first actual
// movement at an intermediate position to test painting order, not just CSS.
test.describe('Sticky mobile header — moving demo piece layers', () => {
  test.use({ isMobile: true, hasTouch: true });
  for (const [game, selector] of [['warcaby', '.disc'], ['szachy', '.piece']]) {
    test(game + ' moving piece remains above neighboring fields', async ({page}) => {
      await page.setViewportSize({width:390,height:844});
      await page.addInitScript(game => {
        const original = Element.prototype.animate;
        Element.prototype.animate = function(...args) {
          const animation = original.apply(this,args);
          if (!window.__demoLayerProbe && this.matches('.disc, .piece') &&
              this.closest('.card')?.dataset.game === game) {
            animation.pause();
            animation.currentTime = 90;
            window.__demoLayerProbe = {node:this, animation};
          }
          return animation;
        };
      }, game);
      await page.goto(process.env.LIVE_MOBILE_HEADER === '1' ? 'https://gracz.pl/' : '/');
      await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
      const home = page.locator('#next-mobile-home');
      const card = home.locator('.card[data-game="' + game + '"]');
      await card.locator('.board').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => !!window.__demoLayerProbe);
      await expect(card.locator(selector + '[data-demo-moving]').first()).toBeAttached();
      const probe = await page.evaluate(() => {
        const {node, animation} = window.__demoLayerProbe;
        const square = node.parentElement;
        const root = node.getRootNode();
        const r = node.getBoundingClientRect(), s = square.getBoundingClientRect();
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        const hit = root.elementFromPoint(x,y);
        const result = {
          outsideDestination:x < s.left || x > s.right || y < s.top || y > s.bottom,
          above:hit === node || node.contains(hit),
          elevated:Number(getComputedStyle(square).zIndex) > 0
        };
        animation.finish();
        return result;
      });
      expect(probe).toEqual({outsideDestination:true,above:true,elevated:true});
      await expect.poll(() => page.evaluate(() => window.__demoLayerProbe.node.hasAttribute('data-demo-moving'))).toBe(false);
    });
  }
});


// Owner-approved mobile footer: compact headers, original destinations and cookie action.
test.describe('Sticky mobile header — mobile homepage footer', () => {
  test.use({isMobile:true,hasTouch:true});
  for (const width of [320,390,430]) {
    test('footer groups, links and cookie action at ' + width + 'px', async ({page}) => {
      await page.setViewportSize({width,height:844});
      await page.goto(process.env.LIVE_MOBILE_HEADER === '1' ? 'https://gracz.pl/' : '/');
      await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
      const footer = page.locator('#next-mobile-home .mobile-home-footer');
      await expect(footer.locator('.mobile-footer-group')).toHaveCount(2);
      await expect(footer.getByText('Dla graczy',{exact:true})).toHaveCount(0);
      await expect(footer.getByText('Gry. Wiedza. Społeczność.',{exact:true})).toHaveCount(0);
      await expect(footer.getByRole('link',{name:'O gracz.pl',exact:true})).toHaveAttribute('href','/o-gracz-pl/');
      await expect(footer.getByRole('link',{name:'Newsletter',exact:true})).toHaveAttribute('href','/newsletter/');
      await expect(footer.getByRole('link',{name:'Kontakt',exact:true})).toHaveAttribute('href','/kontakt/');
      await expect(footer.getByRole('link',{name:'Regulamin',exact:true})).toHaveAttribute('href','https://gracz.pl/regulamin/');
      await expect(footer.getByRole('link',{name:'Polityka prywatności',exact:true})).toHaveAttribute('href','https://gracz.pl/polityka-prywatnosci/');
      await expect(footer.locator('.mobile-footer-brand')).toHaveCount(0);
      await expect(footer.locator('.mobile-footer-heading')).toHaveText(['Informacje o serwisie','Informacje prawne']);
      for (const heading of await footer.locator('.mobile-footer-heading').all()) {
        expect(['none','normal']).toContain(await heading.evaluate(el => getComputedStyle(el,'::before').content));
      }
      for (const heading of await footer.locator('.mobile-footer-heading').all()) {
        await expect(heading).toHaveCSS('background-image','none');
        await expect(heading).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
      }
      await expect(footer.locator('#mobile-footer-legal')).toHaveCSS('color','rgb(0, 59, 64)');
      const layout = await footer.evaluate(el => [...el.querySelectorAll('.mobile-footer-group')].map(group => {
        const heading = group.querySelector('.mobile-footer-heading'), links = group.querySelector('.mobile-footer-links');
        return heading.getBoundingClientRect().width < links.getBoundingClientRect().width &&
          [...links.children].every(row => row.getBoundingClientRect().height >= 44 && row.scrollWidth <= row.clientWidth + 1);
      }));
      expect(layout).toEqual([true,true]);
      await footer.getByRole('button',{name:'Ustawienia cookies',exact:true}).click();
      await expect(page.locator('#gracz-cookie-consent')).toBeVisible();
      await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
      await expect(page.locator('#gracz-cookie-consent')).toBeHidden();
    });
  }
});

test('Mobile homepage waits for its styles before showing the first view', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let releaseStyles, observeStyles;
  const stylesPending = new Promise(resolve => { releaseStyles = resolve; });
  const stylesRequested = new Promise(resolve => { observeStyles = resolve; });
  try {
    await page.route('**/assets/next-mobile-home/home.min.css?*', async route => {
      observeStyles();
      await stylesPending;
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'commit' });
    await stylesRequested;
    const mobileHeader = page.locator('#next-mobile-home header.site');
    // Parsing the declarative shadow root may pause at the pending stylesheet.
    // Neither an absent nor a CSS-hidden header may appear before CSS is ready.
    await expect(mobileHeader).toBeHidden();
    await expect(page.locator('#hero-title')).toBeHidden();

    releaseStyles();
    await expect(mobileHeader).toHaveCount(1);
    await expect(mobileHeader).toBeVisible();
    await expect(mobileHeader).toHaveCSS('background-color', 'rgb(0, 59, 64)');
    await expect(page.locator('#hero-title')).toHaveCount(1);
    await expect(page.locator('#hero-title')).toBeHidden();
    await expect(page).toHaveURL('http://127.0.0.1:4173/');
  } finally {
    releaseStyles();
    await page.close();
  }
});

test('Mobile homepage paints before delayed deferred scripts complete', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let releaseScript;
  const scriptPending = new Promise(resolve => { releaseScript = resolve; });
  try {
    await page.addInitScript(() => {
      window.addEventListener('DOMContentLoaded', () => { window.__mobileDomReady = true; }, { once: true });
    });
    await page.route('**/assets/home.js?*', async route => {
      await scriptPending;
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'commit' });
    const mobileHeader = page.locator('#next-mobile-home header.site');
    await expect(mobileHeader).toBeVisible();
    await expect(mobileHeader).toHaveCSS('background-color', 'rgb(0, 59, 64)');
    await expect(page.locator('#hero-title')).toBeHidden();
    expect(await page.evaluate(() => !!window.__mobileDomReady)).toBe(false);
    releaseScript();
    await page.waitForLoadState('load');
  } finally {
    releaseScript();
    await page.close();
  }
});

test('Google-referrer mobile entry prioritizes the real homepage and never reveals the legacy hero', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  let releaseFonts;
  const fontsPending = new Promise(resolve => { releaseFonts = resolve; });
  try {
    await page.addInitScript(() => {
      window.__homeFrames = { styled: 0, legacy: 0, unstyled: 0 };
      const visible = el => el && el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible';
      function sample() {
        const legacy = document.querySelector('#hero-title');
        const mobile = document.querySelector('#next-mobile-home')?.shadowRoot?.querySelector('header.site');
        if (visible(legacy)) window.__homeFrames.legacy++;
        if (visible(mobile)) {
          if (getComputedStyle(mobile).backgroundColor === 'rgb(0, 59, 64)') window.__homeFrames.styled++;
          else window.__homeFrames.unstyled++;
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    await page.route('**/assets/fonts/*.woff2', async route => {
      await fontsPending;
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'commit', referer: 'https://www.google.com/' });
    const mobile = page.locator('#next-mobile-home');
    await expect(mobile.locator('header.site')).toBeVisible();
    await expect(mobile.locator('header.site')).toHaveCSS('background-color', 'rgb(0, 59, 64)');
    await expect.poll(() => page.evaluate(() => window.__homeFrames.styled)).toBeGreaterThan(0);
    expect(await page.evaluate(() => ({
      legacy: window.__homeFrames.legacy,
      unstyled: window.__homeFrames.unstyled,
      first: document.body.firstElementChild.id,
      scheme: getComputedStyle(document.documentElement).colorScheme
    }))).toEqual({ legacy: 0, unstyled: 0, first: 'next-mobile-home', scheme: 'light' });
    releaseFonts();
    await page.waitForLoadState('load');
    await expect(page.getByRole('button', { name: 'Odrzuć wszystko' })).toBeVisible();
    await expect(page).toHaveURL('http://127.0.0.1:4173/');
  } finally {
    releaseFonts();
    await page.close();
  }
});

test('Dark OS mobile entry has a light canvas before and after the legacy stylesheet', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', reducedMotion: 'reduce' });
  let releaseScript;
  const scriptPending = new Promise(resolve => { releaseScript = resolve; });
  try {
    await page.route('**/assets/direct-home.js?*', async route => {
      await scriptPending;
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'commit', referer: 'https://www.google.com/' });
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'light');
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'light');
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(241, 244, 242)');
    await expect(page.locator('#next-mobile-home header.site')).toBeVisible();
    await expect(page.locator('#next-mobile-home header.site')).toHaveCSS('background-color', 'rgb(0, 59, 64)');
    await expect(page.locator('#hero-title')).toBeHidden();
    releaseScript();
    await expect(page.locator('#next-mobile-home header.site')).toBeVisible();
    await page.waitForLoadState('load');
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(241, 244, 242)');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(241, 244, 242)');
    await expect(page.locator('#hero-title')).toBeHidden();
  } finally {
    releaseScript();
    await page.close();
  }
});

test('Direct mobile root loads the lightweight shell without legacy bundles', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', reducedMotion: 'reduce' });
  const urls = [];
  page.on('request', request => urls.push(request.url()));
  try {
    await page.goto('/', { referer: 'https://www.google.com/' });
    await expect(page.locator('#next-mobile-home header.site')).toBeVisible();
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(241, 244, 242)');
    await expect(page.locator('#hero-title')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Odrzuć wszystko' })).toBeVisible();
    expect(urls.some(url => url.includes('/assets/home-direct-mobile-shell-r5.css?'))).toBe(true);
    expect(urls.some(url => /\/assets\/home-lcp-bundle-r1(?:-mobile)?\.css\?/.test(url))).toBe(false);
    expect(urls.some(url => url.includes('/assets/home-owner-next-approved-20261122.css?'))).toBe(false);
    expect(urls.some(url => url.includes('/assets/quick-play-premium-r1.css?'))).toBe(false);
    expect(urls.some(url => url.includes('/assets/home-games-owner-premium-r1.css?'))).toBe(false);
    expect(urls.filter(url => /\/assets\/(?:home-board-(?:gomoku|checkers|chess)\.svg|gracz-crown-premium\.svg)(?:\?|$)/.test(url)), 'Unexpected classic image requests').toEqual([]);
    await expect(page.locator('template[data-classic-image]')).toHaveCount(4);
    expect(urls.some(url => url.includes('/assets/footer-newsletter.css?'))).toBe(false);
    expect(urls.some(url => url.includes('/newsletter/ready'))).toBe(false);
    await page.getByRole('button', { name: 'Odrzuć wszystko' }).click();
    await expect(page.getByRole('button', { name: 'Odrzuć wszystko' })).toBeHidden();
  } finally { await page.close(); }
});

test('Mobile direct root never initializes the hidden classic account header', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.goto('/', { referer: 'https://www.google.com/' });
    await page.waitForLoadState('load');
    const header = page.locator('header.site-header');
    await expect(header).toBeHidden();
    expect(await header.getAttribute('data-session-header')).toBeNull();
    await expect(page.locator('#next-mobile-home header.site')).toBeVisible();
    await expect(page.locator('#next-mobile-home [data-account-open="login"]').first()).toHaveAttribute('href', '#account-login');
    await expect(page.locator('#next-mobile-home [data-account-open="register"]').first()).toHaveAttribute('href', '#account-register');
    await expect(page.locator('#next-mobile-home a[href*="gracz-contact-api.onrender.com/konto/"]')).toHaveCount(0);
    await expect(page).toHaveURL('http://127.0.0.1:4173/');
    await page.setViewportSize({ width: 1280, height: 844 });
    await expect(header).toHaveAttribute('data-session-header', 'out');
    await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('link[data-home-owner-css]')?.sheet))).toBe(true);
    await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('link[href*="home-games-owner-premium-r1.css"]')?.sheet))).toBe(true);
  } finally { await page.close(); }
});

test('Failed mobile stylesheet restores the styled classic homepage', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.route('**/assets/next-mobile-home/home.min.css?*', route => route.abort());
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-classic-home', '');
    await expect(page.locator('#hero-title')).toBeVisible();
    await expect(page.locator('header.site-header')).toHaveAttribute('data-session-header', 'out');
    await expect(page.locator('#next-mobile-home')).toBeHidden();
    await expect(page.locator('link[data-home-css-viewport]')).toHaveAttribute('href', /home-lcp-bundle-r1-mobile\.css/);
    await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('link[data-home-owner-css]')?.sheet))).toBe(true);
  } finally { await page.close(); }
});

test('Mobile homepage is visible with JavaScript disabled', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  try {
    await page.goto('/');
    const mobile = page.locator('#next-mobile-home');
    await expect(mobile.getByRole('heading', { name: 'Zostań najlepszym graczem' })).toBeVisible();
    await expect(mobile.locator('header.site')).toHaveCSS('background-color', 'rgb(0, 59, 64)');
    await expect(page.locator('#hero-title')).toBeHidden();
    await expect(page).toHaveURL('http://127.0.0.1:4173/');
  } finally {
    await page.close();
  }
});

test('Direct mobile homepage quick start opens the tables and the guest page still opens the bot game', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const game = 'https://gracz-next-mobile-panel.onrender.com/gry/szachy/lokalnie/?quick=1&bot=N1&mode=bot';
  try {
    await page.route(game, route => route.fulfill({ contentType: 'text/html', body: '<title>Szachy</title>' }));
    await page.goto('/');
    await page.getByRole('button', { name: 'Odrzuć wszystko' }).click();
    await page.route('https://graj.gracz.pl/panel-gracza/', route => route.fulfill({ contentType: 'text/html', body: '<title>Stoły</title>' }));
    await page.getByRole('link', { name: /Szybki start/ }).click();
    await expect(page).toHaveURL('https://graj.gracz.pl/panel-gracza/#stoly');
    await page.goto('/szybki-start/');
    await page.locator('#szachy [data-bot]').click();
    await expect(page).toHaveURL(game);
  } finally {
    await page.close();
  }
});

test('Mobile explicit legacy homepage does not redirect and still offers consent choices', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto('/index.html');
    await expect(page).toHaveURL(/\/index\.html$/);
    await expect(page.getByRole('button', { name: 'Odrzuć wszystko' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Akceptuj analitykę' })).toBeVisible();
  } finally {
    await context.close();
  }
});


test('R9 compact scoped mobile stylesheet has the same parsed rule cascade as the approved source', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  try {
    await page.goto('/');
    await expect(page.locator('#next-mobile-home header.site')).toBeVisible();
    const rules = await page.evaluate(async () => {
      const readRules = async path => {
        const response = await fetch(path);
        if (!response.ok) throw new Error('Stylesheet unavailable: ' + path);
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(await response.text());
        return Array.from(sheet.cssRules, rule => rule.cssText);
      };
      return Promise.all([
        readRules('/assets/next-mobile-home/home.css'),
        readRules('/assets/next-mobile-home/home.min.css')
      ]);
    });
    const { compact } = await import('../../scripts/check-home-premium-css-compact.mjs');
    expect(rules[0].length).toBeGreaterThan(100);
    expect(rules[1].map(compact)).toEqual(rules[0].map(compact));
    await expect(page.locator('#next-mobile-home link[rel="stylesheet"]')).toHaveAttribute('href', '/assets/next-mobile-home/home.min.css?v=critical-r9-menu-touch-r11-play-mode-r1-tournaments-r1-heading-r1-compact-r1-header-r2-actions-r1-piece-layer-r1-footer-r3-pause-r1');
    await expect(page.locator('#gracz-cookie-consent')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Odrzuć wszystko' })).toBeVisible();
  } finally { await page.close(); }
});


test('R10 classic newsletter remains fail-closed and initializes once after mobile resize', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  let readinessRequests = 0;
  try {
    await page.route('https://gracz-contact-api.onrender.com/newsletter/ready', async route => {
      readinessRequests++;
      await route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"ready":false}' });
    });
    await page.goto('/', { referer: 'https://www.google.com/' });
    await expect(page.locator('#next-mobile-home header.site')).toBeVisible();
    await expect(page.locator('.site-footer form[data-newsletter]')).not.toHaveClass(/footer-newsletter-live/);
    await expect(page.locator('.site-footer form[data-newsletter] input[type="email"]')).toBeDisabled();
    await expect(page.locator('.site-footer form[data-newsletter] button[type="submit"]')).toBeDisabled();
    expect(readinessRequests).toBe(0);
    await page.getByRole('button', { name: 'Odrzuć wszystko' }).click();
    await page.setViewportSize({ width: 1280, height: 844 });
    const form = page.locator('.site-footer form[data-newsletter]');
    await expect(form).toHaveClass(/footer-newsletter-live/);
    await expect.poll(() => readinessRequests).toBe(1);
    await expect(form.locator('button[type="submit"]')).toBeDisabled();
    await expect.poll(() => page.evaluate(() => Boolean(document.querySelector('link[data-footer-newsletter-style]')?.sheet))).toBe(true);
    await expect(page.locator('template[data-classic-image]')).toHaveCount(0);
    await expect.poll(() => page.locator('img.owner-crown').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.setViewportSize({ width: 1280, height: 844 });
    expect(readinessRequests).toBe(1);
  } finally { await page.close(); }
});


test('R10 classic image markup survives a no-JS desktop visit', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 844 }, javaScriptEnabled: false });
  try {
    await page.goto('/index.html');
    await expect(page.locator('#hero-title')).toBeVisible();
    await expect(page.locator('img.owner-crown')).toBeVisible();
    await expect.poll(() => page.locator('img.owner-crown').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  } finally { await page.close(); }
});


test('R10 portrait defers landscape thumbnails until rotating to landscape', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const urls = [];
  page.on('request', request => urls.push(request.url()));
  try {
    await page.goto('/');
    const showcase = page.locator('#next-mobile-home [data-landscape-games]');
    await expect(showcase.locator('img')).toHaveCount(3);
    await expect(showcase).toBeHidden();
    expect(await showcase.locator('img[src]').count()).toBe(0);
    expect(urls.filter(url => /\/assets\/home-board-(?:chess|checkers|gomoku)\.svg/.test(url))).toEqual([]);
    await page.getByRole('button', { name: 'Odrzuć wszystko' }).click();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(showcase).toBeVisible();
    await expect(showcase.locator('img[src]')).toHaveCount(3);
    await expect.poll(() => showcase.locator('img').evaluateAll(images => images.every(img => img.complete && img.naturalWidth > 0))).toBe(true);
  } finally { await page.close(); }
});

test('Desktop and mobile share the complete R3 corpus, results, counts and filters', async ({ browser }) => {
  test.setTimeout(60000);
  const root='http://127.0.0.1:4173/';
  const mobileContext=await browser.newContext({viewport:{width:390,height:844}});
  const desktopContext=await browser.newContext({viewport:{width:1280,height:900}});
  const mobile=await mobileContext.newPage();
  const desktop=await desktopContext.newPage();
  const publicPaths=['/','/gry/','/gry/warcaby/','/gry/gomoku/','/gry/warcaby/zasady/','/gry/gomoku/zasady/','/gry/poker-treningowy/','/gry/poker-treningowy/zasady/','/gry/tysiac/','/gry/tysiac/zasady/','/gry-karciane/','/poradniki/','/wyszukiwarka/','/regulamin/','/polityka-prywatnosci/','/newsletter/','/o-gracz-pl/'];
  const observed=page=>{
    const paths=new Set();
    page.on('request',request=>{
      if(request.resourceType()!=='fetch'||!request.url().startsWith(root))return;
      const path=new URL(request.url()).pathname;
      if(path.endsWith('/'))paths.add(path);
    });
    return paths;
  };
  const mobilePaths=observed(mobile),desktopPaths=observed(desktop);
  try {
    await mobile.goto(root);
    await mobile.getByRole('button',{name:'Odrzuć wszystko'}).click();
    const consent=await mobile.evaluate(key=>localStorage.getItem(key),STORAGE_KEY);
    await desktop.addInitScript(({key,consent})=>localStorage.setItem(key,consent),{key:STORAGE_KEY,consent});
    await desktop.route('https://gracz-contact-api.onrender.com/auth/search-ticket',route=>route.fulfill({
      status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'},
      body:JSON.stringify({allowed:true})
    }));
    const mobilePanel=mobile.locator('#home-public-search');
    await mobile.locator('#home-search > summary').click();
    await expect(mobilePanel).toHaveAttribute('data-search-corpus-state','ready',{timeout:20000});
    await desktop.goto(root+'szukaj/#gate='+'a'.repeat(48));
    const desktopPanel=desktop.locator('#search-page-app');
    await expect(desktopPanel).not.toHaveAttribute('inert','');
    await expect(desktopPanel).toHaveAttribute('data-search-corpus-state','ready',{timeout:20000});
    expect([...mobilePaths].sort()).toEqual([...publicPaths].sort());
    expect([...desktopPaths].sort()).toEqual([...publicPaths].sort());
    const links=panel=>panel.locator('[data-search-result]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('href')));
    for (const phrase of ['szachy','newsletter','utwórz stół','obowiązkowe bicie','@szachy','zzzz-nieistniejacy-wynik-93871']) {
      await mobilePanel.getByRole('searchbox').fill(phrase);
      await desktopPanel.getByRole('searchbox').fill(phrase);
      const m=await links(mobilePanel),d=await links(desktopPanel);
      expect(m).toEqual(d.slice(0,m.length));
      expect(await mobilePanel.locator('[data-search-status]').textContent()).toBe(await desktopPanel.locator('[data-search-status]').textContent());
      if(phrase==='szachy')expect(m).toContain('https://gracz-next-mobile-panel.onrender.com/gry/szachy/lokalnie/?mode=bot');
      if(phrase==='newsletter')expect(m).toContain('/newsletter/');
      if(phrase.startsWith('zzzz'))expect(m).toHaveLength(0);
    }
    await mobilePanel.getByRole('searchbox').fill('szachy');
    await desktopPanel.getByRole('searchbox').fill('szachy');
    await mobilePanel.locator('[data-search-filter="gry"]').click();
    await desktopPanel.locator('[data-search-filter="gry"]').click();
    const m=await links(mobilePanel),d=await links(desktopPanel);
    expect(m).toEqual(d.slice(0,m.length));
    expect(m.length).toBeGreaterThan(0);
  } finally {
    await mobileContext.close();
    await desktopContext.close();
  }
});

// Serve the real public documents under the production hostname in an isolated
// browser context. Verify that a cold mobile visit does not bounce to auth.
test('mobile public menu destinations do not navigate through header sync', async ({ browser }) => {
  const context = await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  try {
    const page=await context.newPage();
    const navigations=[];
    await context.route('https://gracz.pl/**', async route=>{
      const url=new URL(route.request().url());
      const response=await context.request.get('http://127.0.0.1:4173'+url.pathname+url.search);
      await route.fulfill({response});
    });
    await context.route('https://gracz-contact-api.onrender.com/**',route=>route.abort());
    page.on('request',req=>{if(req.isNavigationRequest())navigations.push(req.url());});
    for(const path of ['/gry/','/poradniki/','/o-gracz-pl/','/newsletter/']){
      navigations.length=0;
      await page.goto('https://gracz.pl'+path);
      await expect(page.locator('header.site-header')).toHaveAttribute('data-session-header','unknown');
      await expect(page.locator('header.site-header .header-actions button').filter({hasText:'Konto gracza'})).toBeAttached();
      await expect(page).toHaveURL('https://gracz.pl'+path);
      expect(navigations).toEqual(['https://gracz.pl'+path]);
    }
  } finally {await context.close();}
});

test('Sticky mobile header and footer on every public document', async ({ browserName }) => {
  test.setTimeout(300000);
  const { execFileSync } = require('node:child_process');
  execFileSync(process.execPath, ['scripts/build-global-mobile.mjs', '--check']);
  execFileSync(process.execPath, ['tests/consent/global-mobile.cjs', browserName], {
    stdio: 'inherit',
  });
});


test('Mobile board pause icons stop and resume all demos without a separate row', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/');
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  const home=page.locator('#next-mobile-home');
  const toggles=home.locator('.demo-pause-toggle');
  await expect(toggles).toHaveCount(3);
  await expect(home.locator('.demo-actions')).toHaveCount(0);
  await expect.poll(() => home.locator('.card').first().getAttribute('data-step')).not.toBeNull();
  await toggles.first().click();
  await expect(toggles).toHaveCount(3);
  for(const b of await toggles.all()) await expect(b).toHaveAttribute('aria-pressed','true');
  const snapshot=()=>home.locator('.card').evaluateAll(cards=>cards.map(c=>[c.dataset.step,...Array.from(c.querySelectorAll('.clocks b'),n=>n.textContent)]));
  const stopped=await snapshot();
  await page.waitForTimeout(1800);
  expect(await snapshot()).toEqual(stopped);
  await toggles.nth(1).click();
  for(const b of await toggles.all()) await expect(b).toHaveAttribute('aria-pressed','false');
  await expect.poll(snapshot,{timeout:6000}).not.toEqual(stopped);
});

test('Guest quick start preserves mobile navigation and game-specific destinations', async ({ page }) => {
  const panel = 'https://gracz-next-mobile-panel.onrender.com';
  const multiplayer = 'https://graj.gracz.pl';
  const tables = multiplayer + '/panel-gracza/#stoly';
  const buttons = async (selector, targets) => {
    const links = page.locator(selector);
    await expect(links).toHaveCount(targets.length);
    for (const [i, href] of targets.entries()) {
      await expect(links.nth(i)).toBeVisible();
      await expect(links.nth(i)).toHaveAttribute('href', href);
    }
  };
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/szybki-start/');
  await buttons('header.site a', ['/', panel + '/panel-gracza/#powiadomienia',
    'https://gracz-contact-api.onrender.com/konto/?widok=login', panel + '/panel-gracza/#wiadomosci']);
  await expect(page.locator('#mail span')).toBeHidden();
  for (const detail of [1, 0]) {
    await page.evaluate(detail => window.dispatchEvent(new CustomEvent('gracz:unread-messages', {detail})), detail);
    await expect(page.locator('#mail span')).toBeVisible({ visible: detail > 0 });
  }
  await page.locator('#options').click();
  await buttons('#player-menu a', ['wiadomosci','znajomi','partie','ustawienia'].map(id => panel + '/panel-gracza/#' + id).concat('/kontakt/'));
  await page.keyboard.press('Escape');
  await expect(page.locator('#player-menu')).toBeHidden();
  await page.locator('#options').click();
  await page.locator('#options').click();
  await expect(page.locator('#player-menu')).toBeHidden();
  await buttons('.intro-row a', [panel + '/panel-gracza/#turnieje', tables,
    multiplayer + '/nowy-stol/', '#wybor']);
  await buttons('.start-tabs a', ['/', tables, panel + '/panel-gracza/#partie',
    panel + '/panel-gracza/#znajomi']);
  const games = ['szachy','warcaby','gomoku'].map(game =>
    panel + '/gry/' + game + (game === 'szachy' ? '/lokalnie/?quick=1&bot=N1&mode=bot' : '/boty/?quick=1&bot=N1')
  );
  await buttons('.games a', games);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('.quick-start-link').click();
  await buttons('#wybor a', games);
  await expect(page.locator('.games a:not([data-bot]), #wybor a:not([data-bot])')).toHaveCount(0);
  await expect(page.locator('#wybor button.with-player:disabled')).toHaveCount(3);
  await page.locator('#wybor form button').click();
  await expect(page.locator('.games button.with-player:disabled')).toHaveText(['Z graczem', 'Z graczem', 'Z graczem']);
  await expect(page.locator('aside[aria-label="Miejsce reklamowe"] div')).toBeVisible();
  await page.locator('.start-tabs button').click();
  await buttons('#more a', ['/poradniki/', '/newsletter/', '/kontakt/', '/o-gracz-pl/']);
  await page.locator('#more button').click();
  await page.locator('.guide summary').click();
  await buttons('.guide a', ['/poradniki/']);
  // Same widths as the shared mobile chrome check, which skips this app shell.
  for (const width of [320, 360, 375, 390, 414, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/szybki-start/');
    await expect(page.locator('header.site a.logo')).toBeVisible();
    await expect(page.locator('.start-tabs > :is(a,button)')).toHaveCount(5);
    for (const tab of await page.locator('.start-tabs > :is(a,button)').all()) {
      await expect(tab).toBeInViewport({ ratio: 1 });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const ad = await page.locator('aside[aria-label="Miejsce reklamowe"] div').boundingBox();
    expect(ad.width).toBeLessThanOrEqual(Math.min(width, 336));
    if (width >= 375) expect([ad.width, ad.height]).toEqual([336, 280]);
    const games = await page.locator('.games').boundingBox();
    const tabs = await page.locator('.start-tabs').boundingBox();
    expect(games.y + games.height).toBeLessThanOrEqual(tabs.y);
  }
});

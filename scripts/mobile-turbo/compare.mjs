// Serve both unmodified build outputs on loopback. Same headers, compression, browser & throttling.
import { inspectResize } from './resize.mjs';
import { earlyTaps } from './early.mjs';
import { journeys } from './journeys.mjs';
import { chromium, webkit } from 'playwright-core';
import { executablePath, device, record, measurePW, measureLighthouse } from './metrics.mjs';
import { readdirSync, writeFileSync } from 'node:fs';
import express from 'express';
import compression from 'compression';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const [, , suite, site, baseDir, headDir] = process.argv;
const panel = site === 'panel';
const origins = ['http://127.0.0.1:4173', 'http://127.0.0.1:4174'];
const servers = [baseDir, headDir].map((dir,i) => {
  const app = express();
  app.use(compression());
  app.use(express.static(dir, { setHeaders(res, path) {
    if (path.includes('/_next/static/')) res.setHeader('Cache-Control', 'public,max-age=31536000,immutable');
    else res.setHeader('Cache-Control', 'public,max-age=0,must-revalidate');
  }}));
  return app.listen(4173+i, '127.0.0.1');
});
const paths = root => readdirSync(root,{recursive:true}).filter(p => p.endsWith('.html') && !/admin|^404|^_not-found/.test(p))
  .map(p => '/' + p.replace(/index\.html$/, '')).sort();
const routes = paths(baseDir);
assert.deepEqual(paths(headDir), routes);
const sections = 'start gry stoly partie znajomi wiadomosci portfel turnieje ustawienia profil powiadomienia'.split(' ');
if (!panel) routes.push('/?mobile-search=1');
if (panel) {
  routes.push('/gry/szachy/lokalnie/?mode=bot');
  routes.push(...sections.map(s => '/panel-gracza/#' + s));
  for (const p of ['gomoku/boty','warcaby/boty','szachy/lokalnie'])
    routes.push('/gry/' + p + '/?quick=1&bot=N1&minutes=7' + (p.startsWith('szachy')?'&mode=bot':''));
}
const important = p => /^\/$|^\/gry\/$|^\/szukaj\/$|#(stoly|turnieje|start|znajomi|ustawienia)$|nowy-stol|szybki-start|boty\/$|lokalnie\/\?mode=bot$/.test(p);
const widths = [320,360,375,390,414,430];
const key = (p) => p.replace(/[^\w]+/g, '_');
function fail(path,e) {
  record({ path, error: e.message.slice(0,320) });
  process.exitCode = 1;
}
async function visual(engine, selected) {
  const browser = await (engine === 'webkit' ? webkit.launch() : chromium.launch({executablePath}));
  try {
    const pages = await Promise.all(origins.map(async () => {
      const page = await browser.newPage({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true,
        locale:'pl-PL', reducedMotion:'reduce' });
      // Only visual regression runs are isolated. Never intercept performance measurements.
      await page.route('https://**', r => r.abort());
      page.setDefaultTimeout(7500);
      return page;
    }));
    if (panel) {
      for (const [i,page] of pages.entries()) try {
        await page.goto(origins[i] + '/nowy-stol/');
        await page.locator('[data-table-ready]').waitFor();
        await page.getByRole('button',{name:'Inny gracz'}).tap();
        assert(await page.locator('main form button[type=submit]').isDisabled());
        await page.getByRole('button',{name:'Komputer (bot)'}).tap();
        for (const name of ['Warcaby','Gomoku','Szachy']) {
          const choice = page.locator('main fieldset').first().getByRole('button',{name});
          await choice.tap();
          assert.equal(await choice.getAttribute('aria-pressed'),'true');
        }
        await page.locator('main form button[type=submit]').tap();
        await page.locator('[data-game-board]').first().waitFor();
        await page.goto(origins[i] + '/szukaj/');
        await page.locator('main input[type=search]').fill('szachy');
        await page.locator('main nav[aria-label="Wyniki wyszukiwania"] a').first().waitFor();
        record({engine,path:'form-board-search',origin:origins[i],pass:true});
      } catch (e) { fail(engine + ' form-board-search ' + origins[i], e); }
    }
    for (const path of selected) {
      const errors = [[],[]];
      const handlers = pages.map((p,i) => e => errors[i].push(e.message));
      try {
        await Promise.all(pages.map(async (page,i) => {
          page.on('pageerror',handlers[i]);
          await page.goto('about:blank');
          const response = await page.goto(origins[i]+path);
          assert.equal(response.status(),200);
          if (panel && path === '/') await page.waitForURL('**/portal/mobile-home-original-bots.html');
          if (panel && path==='/szukaj/') await page.locator('main nav[aria-label="Wyniki wyszukiwania"] a').first().waitFor();
          if (panel && path.includes('#')) await page.locator('[data-panel-section="'+path.split('#')[1]+'"]').waitFor();
          if (path.includes('quick=')) await page.locator('[data-game-board]').first().waitFor();
          if (path === '/nowy-stol/') await page.locator('[data-table-ready] form').waitFor();
          if (path === '/?mobile-search=1')
            await page.locator('#next-mobile-home [data-search-corpus-state=ready]').waitFor({state:'attached'});
          if (!panel && path === '/szukaj/') await page.locator('#search-access-layer').waitFor();
          else await page.locator('header.site:visible').first().waitFor();
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          const reject = page.locator('[data-gcc-reject]').first();
          if (await reject.isVisible()) await reject.click();
        }));
        for (const width of widths) {
          const samples = await Promise.all(pages.map(async (page) => {
            await page.setViewportSize({width,height:844});
            await page.waitForTimeout(95);
            return page.evaluate(() => {
              const shadow = (document.querySelector('#next-mobile-home') || document.querySelector('[data-global-header]'))?.shadowRoot;
              const header = shadow?.querySelector('header.site') || document.querySelector('header.site');
              const actions = (shadow?.querySelector('.intro-row') ? shadow : document).querySelectorAll('.intro-row > a');
              const shape = el => {
                const r = el.getBoundingClientRect(), c = getComputedStyle(el);
                return [el.textContent.trim().slice(0,30),Math.round(r.x),Math.round(r.width),Math.round(r.height),c.color,c.backgroundColor];
              };
              return { width: innerWidth, overflow: document.documentElement.scrollWidth-innerWidth,
                header:header && shape(header), actions:[...actions].map(shape),
                canonical:document.querySelector('link[rel=canonical]')?.getAttribute('href'),
                nav: [...document.querySelectorAll('nav[aria-label="Nawigacja mobilna"] a')].map(shape) };
            });
          }));
          assert.deepEqual(samples[1],samples[0], JSON.stringify({width,samples}).slice(0,310));
          assert.equal(samples[1].width,width);
          assert.ok(samples[1].overflow <= 1, 'overflow ' + width + ' ' + samples[1].overflow);
          if (panel || path === '/' || path === '/?mobile-search=1') assert.equal(samples[1].actions.length,4,'action count ' + width);
          if (width === 390) {
            const png = await Promise.all(pages.map(p => p.screenshot({ animations:'disabled' })));
            const [a,b] = png.map(buffer => PNG.sync.read(buffer));
            const delta = pixelmatch(a.data,b.data,null,a.width,a.height,{threshold:0.1})/(a.width*a.height);
            record({engine,path,delta});
            if (delta > 0.001) png.forEach((frame,i) => writeFileSync('results/'+engine+'-'+key(path)+'-'+i+'.png',frame));
            if (delta > 0.01) fail(path, Error('visual change ' + delta));
          }
        }
        assert.deepEqual(errors[1].filter(msg => !errors[0].includes(msg)),[]);
        record({engine,path,widths});
      } catch(e) { fail(path,e); }
      finally { pages.forEach((p,i) => p.off('pageerror',handlers[i])); }
    }
  } finally { await browser.close(); }
}
async function transitions(browser) {
  const scenarios = panel ? [
    ['/panel-gracza/#start','[data-mobile-panel] a[href="/nowy-stol/"]','[data-table-ready]'],
    ['/nowy-stol/','a[href="/panel-gracza/#stoly"]','[data-panel-section="stoly"]'],
    ...['gry','profil','stoly','partie','znajomi','ustawienia','wiadomosci'].map(k =>
      ['/panel-gracza/#start','a[href="#'+k+'"]','[data-panel-section="'+k+'"]']),
  ] : [
    ['/','.quick-start-link','#quick-sheet[open] .quick-game'],
    ['/','[data-account-open="login"]','dialog.account-dialog[open] [data-action="login"]'],
    ['/','[data-account-open="register"]','dialog.account-dialog[open] [data-action="register"]'],
    ['/','#home-search summary','[data-search-corpus-state="ready"]'],
    ['/gry/','[data-global-header] #home-search summary','[data-search-corpus-state="ready"]'],
    ['/gry/','[data-global-header] a.logo','#next-mobile-home .intro-row'],
  ];
  for (const [from,selector,target] of scenarios) for (let run=1;run<=3;run++) for (const origin of origins) {
    const {page,context}=await device(browser);
    try {
      page.setDefaultTimeout(8000);
      for (const cache of ['cold','warm']) {
        await page.goto('about:blank');
        await page.goto(origin+from);
        const reject = page.locator('[data-gcc-reject]').first();
        if (await reject.isVisible()) await reject.click();
        const button=page.locator(selector).filter({visible:true}).first();
        await button.waitFor();
        if (from==='/') await page.waitForFunction(() => {
          const root=document.querySelector('#next-mobile-home')?.shadowRoot;
          return root?.querySelector('dialog.account-dialog') && root.querySelector('.card[data-step]');
        });
        await button.scrollIntoViewIfNeeded();
        const requests=[];
        const track = r => requests.push([r.resourceType(),new URL(r.url()).pathname]);
        page.on('request',track);
        const start=Date.now();
        await button.tap();
        await page.locator(target).first().waitFor({state:target.includes('corpus')?'attached':'visible'});
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        const ms=Date.now()-start;
        if (panel && origin === origins[1] && requests.some(r => r[0]==='document')) {
          fail(origin+from+' '+selector, Error('Unexpected document navigation'));
        }
        if (target.includes('corpus')) {
          await page.locator('#home-search input[type="search"]').first().fill('warcaby');
          await page.locator('#home-search [data-search-result]').first().waitFor({state:'attached'});
        }
        page.off('request',track);
        record({origin,from,selector,run,cache,ms,requests:requests.length,documents:requests.filter(r=>r[0]==='document').length,
          eventMax:await page.evaluate(() => window.turboVitals?.eventMax)});
      }
    } catch(e) { fail(origin+from+' '+selector,e); }
    finally { await context.close(); }
  }
}
try {
  const [kind,part,total] = suite.split('-');
  const selected = suite === 'lh-core'
    ? ['/panel-gracza/#start','/nowy-stol/','/szukaj/']
    : routes.filter((p,i) => !total || i % Number(total) === Number(part));
  const repeats = path => !panel || important(path) ? 3 : 1;
  if (kind === 'resize') await inspectResize();
  else if (['chromium','webkit'].includes(kind)) await visual(kind, selected);
  else {
    const browser = kind === 'lh' ? null : await chromium.launch({executablePath});
    try {
      if (kind === 'early') await earlyTaps(browser, origins[1]);
      else if (kind === 'clicks') await transitions(browser);
      else if (['journey', 'cross'].includes(kind)) await journeys(browser, origins, Number(part), Number(total), kind === 'cross');
      else for (const path of selected) for (let run=1;run<=repeats(path);run++) {
        for (const origin of run%2 ? origins : [...origins].reverse()) {
          try {
            if (kind==='lh') await measureLighthouse(origin+path,run);
            else await measurePW(browser,origin+path,run,path === '/?mobile-search=1' ? 4000 : 1200);
          } catch(e) { fail(origin+path,e); }
        }
      }
    } finally { await browser?.close(); }
  }
} finally { servers.forEach(s => s.close()); }

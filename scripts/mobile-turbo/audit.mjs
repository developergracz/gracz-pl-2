// Anonymous routes only. Never persist HTML, user inputs, cookies or HTTP headers other than cache policy.
import { chromium } from 'playwright-core';
import { mkdirSync, appendFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import lighthouse from 'lighthouse';
import { launch } from 'chrome-launcher';

const [suite] = process.argv.slice(2);
const home = 'https://gracz.pl';
const panel = 'https://gracz-next-mobile-panel.onrender.com';
const website = readdirSync('../../maintenance-site', { recursive: true })
  .filter(p => /(^|\/)index\.html$/.test(p) && !/admin/.test(p))
  .map(p => '/' + p.slice(0, -10)).sort();
const sections = 'start gry stoly partie znajomi wiadomosci portfel turnieje ustawienia profil powiadomienia'.split(' ');
const next = ['/', '/portal/mobile-home-original-bots.html', '/portal/szybki-start.html',
  '/nowy-stol/', '/gry/', '/gry/gomoku/', '/gry/szachy/', '/gry/warcaby/',
  '/gry/szachy/lokalnie/?mode=bot', '/gry/gomoku/boty/', '/gry/warcaby/boty/',
  '/poradniki/', '/szukaj/', '/o-gracz-pl/', '/newsletter/', '/gry-karciane/',
  ...website.filter(p => p.endsWith('/zasady/')), ...sections.map(s => '/panel-gracza/#' + s)];
const routes = [...website.map(p => home + p), ...next.map(p => panel + p)];
const priority = new Set([home + '/', home + '/gry/', home + '/szukaj/',
  ...next.filter(p => /#(stoly|turnieje|start|znajomi|ustawienia)$|nowy-stol|szybki-start|boty\/|lokalnie/.test(p)).map(p => panel + p)]);
const executablePath = execFileSync('which', ['google-chrome'], { encoding: 'utf8' }).trim();
const viewport = { width: 390, height: 844 };
mkdirSync('results', { recursive: true });
function record(row) {
  const json = JSON.stringify(row);
  appendFileSync('results/' + suite + '.ndjson', json + '\n');
  const { files, links, ...short } = row;
  console.log(JSON.stringify(short));
}
async function measureLighthouse(url, run) {
  const chrome = await launch({ chromePath: executablePath, chromeFlags: ['--headless=new'] });
  try {
    const { lhr } = await lighthouse(url, { port: chrome.port, onlyCategories: ['performance'], logLevel: 'error' });
    if (lhr.runtimeError) throw Error(lhr.runtimeError.code);
    const metric = key => lhr.audits[key]?.numericValue;
    record({ url, run, final: lhr.finalDisplayedUrl, lh: Math.round(lhr.categories.performance.score * 100),
      fcp: metric('first-contentful-paint'), lcp: metric('largest-contentful-paint'),
      cls: metric('cumulative-layout-shift'), tbt: metric('total-blocking-time'),
      unusedJS: metric('unused-javascript'), unusedCSS: metric('unused-css-rules'),
      bytes: metric('total-byte-weight'), requests: lhr.audits['network-requests'].details?.items?.length });
  } finally { await chrome.kill(); }
}
async function device(browser) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'pl-PL' });
  await context.addInitScript(() => {
    performance.setResourceTimingBufferSize(1500);
    const m = window.turboVitals = { cls: 0, blocking: 0 };
    let start = 0, end = 0, shifts = 0;
    for (const type of ['largest-contentful-paint', 'layout-shift', 'longtask', 'event']) {
      new PerformanceObserver(list => {
        for (const e of list.getEntries()) {
          if (type === 'largest-contentful-paint') m.lcp = e.startTime;
          if (type === 'layout-shift' && !e.hadRecentInput) {
            if (e.startTime - start >= 5000 || e.startTime - end >= 1000) { start = e.startTime; shifts = 0; }
            end = e.startTime;
            m.cls = Math.max(m.cls, shifts += e.value);
          }
          if (type === 'longtask') m.blocking += Math.max(0, e.duration - 50);
          if (type === 'event' && e.interactionId) m.eventMax = Math.max(m.eventMax || 0, e.duration);
        }
      }).observe({ type, buffered: true, durationThreshold: 16 });
    }
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline:false, latency:150,
    downloadThroughput: 1600 * 1024 / 8, uploadThroughput: 750 * 1024 / 8, connectionType:'cellular4g' });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  return { page, context };
}
async function measurePW(browser, url, run) {
  const { context, page } = await device(browser);
  try {
    for (const cache of ['cold','warm']) {
      // A fresh tab with a shared HTTP cache forces a real document visit, even for hash routes.
      if (cache === 'warm') await page.goto('about:blank');
      const redirects = [];
      const track = r => { if (r.request().isNavigationRequest()) redirects.push([r.status(), new URL(r.url()).pathname]); };
      page.on('response', track);
      const response = await page.goto(url, { waitUntil: 'load', timeout: 60000 });
      await page.waitForTimeout(1700);
      page.off('response', track);
      const result = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const resources = [nav,...performance.getEntriesByType('resource')];
        return { final: location.href, status: nav.responseStatus, ttfb: nav.responseStart, load: nav.loadEventEnd,
          fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime, ...window.turboVitals,
          requests: resources.length, bytes: resources.reduce((s,r) => s+r.transferSize,0),
          files: resources.map(r => [new URL(r.name).pathname,r.transferSize,r.decodedBodySize,Math.round(r.duration)]),
          links: [...new Set([...document.links].filter(a => ['gracz.pl','gracz-next-mobile-panel.onrender.com'].includes(a.hostname))
            .map(a => a.origin + a.pathname + a.hash))] };
      });
      record({ url, run, cache, redirects, policy: response.headers()['cache-control'],
        encoding: response.headers()['content-encoding'], ...result });
    }
  } finally { await context.close(); }
}
async function clicks(browser) {
  for (let run = 1; run <= 3; run++) {
    for (const key of ['tournaments','tables','create-table','quick-start','login','register','search']) {
      const { context, page } = await device(browser);
      try {
        for (const cache of ['cold','warm']) {
          await page.goto(home + '/');
          const reject = page.getByRole('button', { name: 'Odrzuć wszystko' });
          if (await reject.isVisible()) await reject.click();
          const selector = key === 'search' ? '#home-search summary' :
            ['login','register'].includes(key) ? '[data-account-open="' + key + '"]' : '.' + key + '-link';
          const button = page.locator('#next-mobile-home ' + selector + ':visible').first();
          await button.waitFor({ timeout: 8000 });
          const target = { login:'dialog.account-dialog[open]', register:'dialog.account-dialog[open]',
            search:'#home-search[open] input', 'quick-start':'#quick-sheet[open] button.quick-game',
            'create-table':'main form,main h1', tournaments:'main h1,main h2', tables:'[data-mobile-panel="stoly"]' }[key];
          const before = Date.now();
          await button.tap({ timeout: 6000 });
          if (['tables','tournaments','create-table'].includes(key)) await page.waitForURL(panel + '/**', { waitUntil:'commit' });
          await page.locator(target).filter({ visible:true }).first().waitFor({ timeout: 12000 });
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          const ms = Date.now()-before;
          await page.waitForTimeout(200);
          record({ key, run, cache, final:page.url(), ms, eventMax:await page.evaluate(() => window.turboVitals?.eventMax) });
        }
      } catch (e) { record({key,run,error:e.message.slice(0,180)}); process.exitCode = 1; }
      finally { await context.close(); }
    }
  }
}
const lh = suite.startsWith('lh');
const browser = lh ? null : await chromium.launch({ executablePath });
try {
  if (suite === 'clicks') await clicks(browser);
  else for (const [i,url] of routes.entries()) {
    if (i % (lh ? 3 : 2) !== Number(suite.at(-1))) continue;
    for (let run = 1; run <= (priority.has(url) ? 3 : 1); run++) {
      try {
        if (lh) await measureLighthouse(url,run);
        else await measurePW(browser,url,run);
      } catch (e) { record({url,run,error:e.message.slice(0,200)}); process.exitCode = 1; }
    }
  }
} finally { await browser?.close(); }

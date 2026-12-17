import { mkdirSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import lighthouse from 'lighthouse';
import { launch } from 'chrome-launcher';

const [suite] = process.argv.slice(2);
export const executablePath = execFileSync('which', ['google-chrome'], { encoding: 'utf8' }).trim();
const viewport = { width: 390, height: 844 };
mkdirSync('results', { recursive: true });
export function record(row) {
  const json = JSON.stringify(row);
  appendFileSync('results/' + suite + '.ndjson', json + '\n');
  const { files, links, ...short } = row;
  if (files && row.run === 1 && row.cache === 'cold') {
    short.largest = files.filter(f => f[1] > 10000).sort((a,b) => b[1]-a[1]).slice(0,5).map(f => f.slice(0,2));
  }
  console.log(JSON.stringify(short));
}
export async function measureLighthouse(url, run) {
  const chrome = await launch({ chromePath: executablePath, chromeFlags: ['--headless=new'] });
  try {
    const { lhr } = await lighthouse(url, { port: chrome.port, onlyCategories: ['performance'], logLevel: 'error' });
    if (lhr.runtimeError) throw Error(lhr.runtimeError.code);
    const metric = key => lhr.audits[key]?.numericValue;
    record({ url, run, final: lhr.finalDisplayedUrl, lh: lhr.categories.performance.score == null ? null : Math.round(lhr.categories.performance.score * 100),
      fcp: metric('first-contentful-paint'), lcp: metric('largest-contentful-paint'),
      cls: metric('cumulative-layout-shift'), tbt: metric('total-blocking-time'),
      unusedJS: metric('unused-javascript'), unusedCSS: metric('unused-css-rules'),
      bytes: metric('total-byte-weight'), requests: lhr.audits['network-requests'].details?.items?.length });
  } finally { await chrome.kill(); }
}
export async function device(browser) {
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
export async function measurePW(browser, url, run, settle = 1700) {
  const { context, page } = await device(browser);
  try {
    for (const cache of ['cold','warm']) {
      // A fresh tab with a shared HTTP cache forces a real document visit, even for hash routes.
      if (cache === 'warm') await page.goto('about:blank');
      const redirects = [];
      const track = r => { if (r.request().isNavigationRequest()) redirects.push([r.status(), new URL(r.url()).pathname]); };
      page.on('response', track);
      const response = await page.goto(url, { waitUntil: 'load', timeout: 60000 });
      await page.waitForTimeout(settle);
      page.off('response', track);
      const result = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        const resources = [nav,...performance.getEntriesByType('resource')];
        return { final: location.origin + location.pathname + (/^#[a-z]+$/.test(location.hash) ? location.hash : ''), status: nav.responseStatus, ttfb: nav.responseStart, load: nav.loadEventEnd,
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

// Run against a sibling checkout of the public website. No CDN, runtime cross-origin
// requests, cookies or CSP exceptions. Only published search text is snapshotted.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const root = path.resolve(__dirname, '../maintenance-site');
const assets = path.join(root, 'assets');
const dest = (name, data) => fs.writeFileSync(path.join(assets, name), data);
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  });
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://gracz.pl') return route.abort();
      if (url.pathname === '/blank') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
      const file = path.join(root, url.pathname, url.pathname.endsWith('/') ? 'index.html' : '');
      return fs.existsSync(file) ? route.fulfill({path:file}) : route.abort();
    });
    await page.goto('https://gracz.pl/blank');
    const corpus = await page.evaluate(async () =>
      (await import('/assets/next-mobile-home/public-search.mjs')).loadCorpus());
    assert.deepEqual(corpus.unavailable, []);
    assert(corpus.items.length);
    fs.mkdirSync(path.join(assets, 'next-mobile-home'), {recursive:true});
    dest('next-mobile-home/public-snapshot.mjs',
      '// Generated public R3 text, same-origin snapshot.\nexport async function loadCorpus(){return ' +
      JSON.stringify(corpus) + ';}\n');
  } finally {
    await browser.close();
  }
})();

// Anonymous routes only. Never persist HTML, user inputs, cookies or HTTP headers other than cache policy.
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { executablePath, device, record, measurePW, measureLighthouse } from './metrics.mjs';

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
const extras = [home + '/?mobile-search=1', panel + '/panel-gracza/', panel + '/panel-gracza/?widok=moje#stoly',
  panel + '/gry/szachy/lokalnie/', ...['gomoku/boty', 'warcaby/boty', 'szachy/lokalnie'].map(p =>
    panel + '/gry/' + p + '/?quick=1&bot=N1&minutes=7' + (p.startsWith('szachy') ? '&mode=bot' : ''))];
const routes = suite.endsWith('extra') ? extras : [...website.map(p => home + p), ...next.map(p => panel + p)];
const priority = new Set([home + '/', home + '/gry/', home + '/szukaj/',
  ...next.filter(p => /#(stoly|turnieje|start|znajomi|ustawienia)$|nowy-stol|szybki-start|boty\/|lokalnie/.test(p)).map(p => panel + p)]);
async function clicks(browser) {
  for (let run = 1; run <= 3; run++) {
    for (const key of ['tournaments','tables','create-table','quick-start','login','register','search']) {
      const { context, page } = await device(browser);
      try {
        for (const cache of ['cold','warm']) {
          await page.goto('about:blank');
          await page.goto(home + '/');
          // Measure ready-to-use controls separately from the race at first paint.
          await page.waitForFunction(() => {
            const root = document.querySelector('#next-mobile-home')?.shadowRoot;
            return root?.querySelector('dialog.account-dialog') && root.querySelector('.card[data-step]');
          });
          const reject = page.getByRole('button', { name: 'Odrzuć wszystko' });
          if (await reject.isVisible()) await reject.click();
          const selector = key === 'search' ? '#home-search summary' :
            ['login','register'].includes(key) ? '[data-account-open="' + key + '"]' : '.' + key + '-link';
          const button = page.locator('#next-mobile-home ' + selector + ':visible').first();
          await button.waitFor({ timeout: 8000 });
          const target = { login:'dialog.account-dialog[open]', register:'dialog.account-dialog[open]',
            search:'#home-search[open] input', 'quick-start':'#quick-sheet[open] button.quick-game',
            'create-table':'[data-table-ready]', tournaments:'[data-panel-section="turnieje"]', tables:'[data-mobile-panel="stoly"]' }[key];
          const before = Date.now();
          await button.tap({ timeout: 6000 });
          if (['tables','tournaments','create-table'].includes(key)) await page.waitForURL(panel + '/**', { waitUntil:'commit' });
          await page.locator(target).filter({ visible:true }).first().waitFor({ timeout: 12000 });
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          const ms = Date.now()-before;
          if (key === 'search') await page.locator('#next-mobile-home [data-search-corpus-state=ready]').waitFor({state:'attached'});
          const complete = Date.now()-before;
          await page.waitForTimeout(200);
          record({ key, run, cache, final:page.url(), ms, complete, eventMax:await page.evaluate(() => window.turboVitals?.eventMax) });
        }
      } catch (e) { record({key,run,error:e.message.slice(0,180)}); process.exitCode = 1; }
      finally { await context.close(); }
    }
  }
}
const lh = suite.startsWith('lh');
const browser = lh ? null : await chromium.launch({ executablePath });
try {
  if (suite === 'links') {
    // Additional destinations discovered through Resource Timing audit links.
    // Do not follow administrative hand-offs or submit forms.
    for (const url of [panel+'/gry/tysiac/',panel+'/gry/poker-treningowy/',
      home+'/paneladmin/',home+'/paneladmina/',home+'/systemadmin/']) {
      const response = await fetch(url,{redirect:'manual'});
      record({url,status:response.status,manual:true,bytes:(await response.arrayBuffer()).byteLength});
    }
  } else if (suite === 'clicks') await clicks(browser);
  else for (const [i,url] of routes.entries()) {
    if (!suite.endsWith('extra') && i % (lh ? 3 : 2) !== Number(suite.at(-1))) continue;
    for (let run = 1; run <= (priority.has(url) ? 3 : 1); run++) {
      try {
        if (lh) await measureLighthouse(url,run);
        else await measurePW(browser,url,run);
      } catch (e) { record({url,run,error:e.message.slice(0,200)}); process.exitCode = 1; }
    }
  }
} finally { await browser?.close(); }

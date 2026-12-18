import { device, record } from './metrics.mjs';

const live = 'https://gracz.pl';
const panel = 'https://gracz-next-mobile-panel.onrender.com';
// Only visible links. Do not construct links to token-bearing views or follow administrative routes.
const menu = '#next-mobile-home #home-menu';
const routes = [
  ...['/gry/', '/poradniki/', '/newsletter/', '/o-gracz-pl/'].map(path => ['/', menu, path]),
  ['/', '#next-mobile-home footer', '/kontakt/'],
  ['/polityka-prywatnosci/', 'main', '/regulamin/'],
  ['/regulamin/', 'main', '/polityka-prywatnosci/'],
  ['/gry/', 'main', '/gry-karciane/'],
  ...['gomoku', 'warcaby', 'tysiac', 'poker-treningowy'].flatMap(slug =>
    ['', 'zasady/'].map(tail => ['/gry/', 'main', '/gry/' + slug + '/' + tail])),
];
const cross = ['start','partie','znajomi','wiadomosci','powiadomienia','profil','ustawienia','portfel','turnieje']
  .map(key => ['/', menu, panel + '/panel-gracza/#' + key]);

export async function journeys(browser, origins, part, total, crossSite) {
  const links = crossSite ? cross : routes;
  for (const [index, [from, scope, href]] of links.entries()) {
    if (index % total !== part) continue;
    for (let run = 1; run <= (crossSite ? 1 : 3); run++) {
      const sites = crossSite ? [live] : [...(run === 2 ? origins.slice().reverse() : origins), ...(run === 1 ? [live] : [])];
      for (const origin of sites) {
        const {page,context} = await device(browser);
        const destination = new URL(href, origin);
        const meta = {origin, from, href, run};
        try {
          page.setDefaultTimeout(12000);
          for (const cache of ['cold','warm']) {
            await page.goto('about:blank');
            await page.goto(origin+from);
            const reject = page.locator('[data-gcc-reject]').first();
            if (await reject.isVisible()) await reject.click();
            if (scope === menu) await page.locator(menu+' summary').tap();
            const link = page.locator(scope+' a[href="'+href+'"]:visible').first();
            await link.scrollIntoViewIfNeeded();
            const requests = [];
            const track = r => requests.push(r.resourceType());
            page.on('request', track);
            const start = Date.now();
            await link.tap();
            await page.waitForURL(destination.href, {waitUntil:'commit'});
            if (crossSite) await page.locator('[data-panel-section="'+destination.hash.slice(1)+'"]').first().waitFor();
            else await page.locator('main:visible').first().waitFor();
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
            const ms = Date.now()-start;
            page.off('request', track);
            record({...meta,cache,ms,requests:requests.length,documents:requests.filter(type => type === 'document').length});
          }
        } catch(e) {
          record({...meta,error:e.message.slice(0,320)});
          process.exitCode = 1;
        } finally { await context.close(); }
      }
    }
  }
}

// Read-only check of the public documents. Never follow login redirects, send
// cookies or execute remote code. Run from the repository root before release.
import { readFileSync, readdirSync } from 'node:fs';
import { strict as assert } from 'node:assert';
const website = 'https://gracz.pl';
const panel = 'https://gracz-next-mobile-panel.onrender.com';
const read = file => readFileSync('maintenance-site/' + file, 'utf8');
const pages = readdirSync('maintenance-site', { recursive: true })
  .filter(file => file.endsWith('.html') && !/^(?:paneladmina?|systemadmin)\//.test(file))
  .map(file => website + '/' + file.replace(/index\.html$/, ''));
const panelPaths = [
  '/', '/gry/', '/gry-karciane/', '/newsletter/', '/nowy-stol/', '/o-gracz-pl/',
  '/panel-gracza/', '/poradniki/', '/portal/mobile-home-original-bots.html',
  '/portal/szybki-start.html', '/szukaj/', '/gry/gomoku/', '/gry/szachy/',
  '/gry/warcaby/', '/gry/gomoku/boty/', '/gry/warcaby/boty/', '/gry/szachy/lokalnie/',
  ...['gomoku', 'warcaby', 'poker-treningowy', 'tysiac'].map(game => '/gry/' + game + '/zasady/'),
];
const home = read('index.html');
const sheet = home.match(/<link href="([^"]+home\.min\.css[^"]+)" rel="stylesheet"/)[1];
const documents = new Set([...pages, ...panelPaths.map(path => panel + path)]);
const failures = [];
for (const url of [...documents, website + '/sitemap.xml', website + sheet]) {
  try {
    const response = await fetch(url, {redirect:'manual',signal:AbortSignal.timeout(15000)});
    assert.equal(response.status, 200);
    const body = await response.text();
    if (documents.has(url)) assert.match(response.headers.get('content-type') || '', /text\/html/);
    if (url === website + '/') {
      for (const [start, end] of [
        ['<header class="site">', '<main>'],
        ['<footer class="mobile-site-footer', '<dialog class="quick-sheet"'],
      ]) {
        const part = home.slice(home.indexOf(start), home.indexOf(end, home.indexOf(start))).trim();
        assert(part && body.includes(part), 'Live homepage mismatch ' + start);
      }
      assert(body.includes(sheet), 'Live stylesheet version');
    }
    if (url === website + sheet) assert(body === read(sheet.slice(1).split('?')[0]), 'Live stylesheet contents');
    if (url.endsWith('sitemap.xml')) {
      const locations = Array.from(body.matchAll(/<loc>(.*?)<\/loc>/g), m => m[1]);
      assert(locations.length);
      for (const location of locations) assert(documents.has(location), 'Unlisted ' + location);
    }
    console.log('PASS', url);
  } catch (error) {
    failures.push(url);
    console.error('FAIL', url, error.message.slice(0, 120));
  }
}
assert.deepEqual(failures, []);

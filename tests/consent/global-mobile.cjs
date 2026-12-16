// Run from the repository root with the consent Playwright installation on NODE_PATH.
// Optionally supply the locally built Next static export as a second origin.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
const www = process.env.WWW || 'http://127.0.0.1:4173';
const portal = process.env.PORTAL;
const urls = (dir, origin) => fs.readdirSync(dir,{recursive:true})
  .filter(f=>f.endsWith('.html') && !/^(?:paneladmina?|systemadmin|404|_not-found)(?:\/|\.)/.test(f))
  .map(f=>origin+'/'+f.replace(/index\.html$/,''));
const routes = urls('maintenance-site',www);
if (portal) {
  routes.push(...urls(process.env.EXPORT_DIR,portal));
  for (const id of ['start','gry','stoly','partie','znajomi','wiadomosci','portfel','turnieje','ustawienia','profil','powiadomienia'])
    routes.push(portal+'/panel-gracza/#'+id);
  for (const [game,path] of [['gomoku','boty'],['warcaby','boty'],['szachy','lokalnie']])
    routes.push(portal+'/gry/'+game+'/'+path+'/?quick=1&bot=N1&minutes=7'+(game==='szachy'?'&mode=bot':''));
}
const widths = [320,360,375,390,414,430];
const header = 'header.site:visible';
const footer = 'footer.mobile-home-footer:visible';
async function snapshot(page) {
  await page.waitForFunction(()=>{
    const top=document.querySelector('[data-global-header],#next-mobile-home')?.shadowRoot;
    const bottom=document.querySelector('[data-global-footer]')?.shadowRoot||top;
    return top?.querySelector('header.site')?.offsetWidth && bottom?.querySelector('footer.mobile-home-footer')?.offsetWidth;
  });
  if (page.url()===www+'/') {
    // The declarative header can paint before both dynamic imports finish.
    // Navigating away from the reference page then aborts the modules in WebKit.
    await page.waitForFunction(()=>{
      const home=document.getElementById('next-mobile-home')?.shadowRoot;
      const invites=home?.querySelectorAll('.card[data-game] .controls button:nth-child(3)');
      return home?.querySelector('dialog.account-dialog') && invites?.length===3 &&
        [...invites].every(button=>typeof button.onclick==='function');
    });
  }
  await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
  return page.locator(header+', '+footer).evaluateAll(els=>els.map(el=>{
    const ref=el.getBoundingClientRect();
    return [el,...el.querySelectorAll('*')].map(n=>{
      const r=n.getBoundingClientRect(), c=getComputedStyle(n);
      const href=n.tagName==='A'?new URL(n.getAttribute('href'),'https://gracz.pl/'):null;
      return [n.tagName, n.childElementCount?'':n.textContent.trim(),
        href && href.pathname+href.search+href.hash, c.color,c.background,c.font,c.border,c.borderRadius,
        Math.round(r.width),Math.round(r.height),r.width?Math.round(r.left-ref.left):0,r.height?Math.round(r.top-ref.top):0].join('|');
    });
  }));
}
async function check(page,url,reference) {
  if(url.includes('/panel-gracza/#')) await page.goto('about:blank');
  const guest = url===www+'/szukaj/';
  if (guest) {
    await page.goto(url+'#gate=guest');
    await page.locator('#search-access-layer').waitFor();
    assert(await page.locator('#search-page-app').evaluate(n=>n.inert));
    // Exercise the post-session layout via a local one-time ticket response.
    await page.route('**/auth/search-ticket',route=>route.fulfill({
      json:{allowed:true},headers:{'access-control-allow-origin':www,'access-control-allow-headers':'content-type'}
    }));
    // Re-enter from a fresh document. A fragment change alone can reuse the guest page.
    await page.goto('about:blank');
    await page.goto(url+'#gate='+'a'.repeat(48));
    await page.locator('#search-access-layer').waitFor({state:'detached'});
  } else {
    assert.equal((await page.goto(url,{waitUntil:'domcontentloaded'})).status(),200);
    if(url===portal+'/')await page.waitForURL('**/portal/mobile-home-original-bots.html',{waitUntil:'domcontentloaded'});
  }
  if(url.includes('/panel-gracza/#'))await page.locator('[data-panel-section="'+url.split('#')[1]+'"]').waitFor();
  const actual = await snapshot(page);
  // The added stylesheet must never be requested by the canonical homepage.
  if(url===www+'/') {
    assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').filter(e=>e.name.includes('/assets/global-mobile-actions.css')).length),0);
  } else if(!url.includes('/portal/mobile-home-original-bots.html') && url!==portal+'/') {
    assert.equal(await page.locator('[data-global-header] link[href^="/assets/global-mobile-actions.css"]').count(),1);
  }
  const actions = page.locator('.intro-row:visible');
  await actions.waitFor();
  assert.equal(await actions.count(), 1, 'one action row: '+url);
  const buttons = await actions.locator('a').evaluateAll(nodes=>nodes.map(a=>({
    label:a.textContent.trim(), href:a.href, height:a.getBoundingClientRect().height
  })));
  assert.deepEqual(buttons.map(b=>b.label), ['Turnieje','Stoły','Utwórz stół','Szybki start'],url);
  assert(buttons.every(b=>b.height===30),'30px action height: '+url);
  assert.deepEqual(buttons.map(b=>b.href), [
    'https://gracz-next-mobile-panel.onrender.com/panel-gracza/#turnieje',
    'https://gracz-next-mobile-panel.onrender.com/panel-gracza/#stoly',
    'https://gracz-next-mobile-panel.onrender.com/nowy-stol/',
    'https://gracz-next-mobile-panel.onrender.com/portal/szybki-start.html'
  ],'canonical action destinations: '+url);

  assert.equal(actual.length,2);
  for (const [i,part] of actual.entries()) {
    assert.equal(part.length,reference[i].length);
    part.forEach((value,j)=>assert.equal(value,reference[i][j],'geometry/style '+i+' '+j+' '+value+' vs '+reference[i][j]));
  }
  assert.equal(await page.locator('body > header:visible,body > footer:visible,.site-header:visible,.site-footer:visible,.gcc-inline-settings:visible').count(),0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await page.evaluate(()=>window.oldShellPaint),false);
  const bar=page.locator(header);
  await bar.evaluate(el=>{
    const root=el.getRootNode();
    for(const action of ['login','register']){
      root.querySelector('[data-account-open="'+action+'"]').click();
      const dialog=root.querySelector('dialog.account-dialog[open]');
      const submit=dialog?.querySelector('[data-action="'+action+'"] [type=submit]');
      if(!submit?.disabled || !submit.offsetWidth) throw Error('account '+action);
      dialog.querySelector('.dialog-close').click();
    }
  });
  const button=await bar.evaluate(el=>{
    const r=el.querySelector('#home-menu > summary').getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2};
  });
  await page.touchscreen.tap(button.x,button.y);
  await bar.evaluate(el=>{
    const menu=el.querySelector('#home-menu');
    const toggle=menu.querySelector('summary');
    if(!menu.open || [...menu.querySelectorAll('a.menu-button')].filter(a=>a.offsetWidth).length!==16)
      throw Error('menu');
    toggle.click();
    if(menu.open) throw Error('close');
    toggle.click();
    menu.querySelector('[data-menu-search]').click();
  });
  await page.waitForFunction(()=>{
    const root=document.querySelector('[data-global-header],#next-mobile-home').shadowRoot;
    return root.querySelector('#home-search[open] [data-search-corpus-state="ready"]');
  },null,{timeout:15000});
  await bar.evaluate(el=>{
    const input=el.querySelector('input[type=search]');
    input.value='warcaby';
    input.dispatchEvent(new Event('input',{bubbles:true}));
    if(!el.querySelector('[data-search-result]')) throw Error('results');
    const toggle=el.querySelector('#home-search > summary');
    toggle.click();
    toggle.click();
    if(!input.offsetWidth) throw Error('reopen');
    toggle.click();
  });
  await page.evaluate(()=>scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
  await page.waitForFunction(()=>scrollY>0 || document.documentElement.scrollHeight<=innerHeight);
  assert.equal((await bar.boundingBox()).y,0,'sticky');
  // Related cards may finish loading below the fold on the first scroll.
  await page.waitForFunction(el=>{
    scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'});
    const button=document.querySelector('.sticky-mobile-nav-toggle.is-enabled');
    const limit=button?.offsetWidth ? button.getBoundingClientRect().top : innerHeight;
    return el.getBoundingClientRect().bottom<=limit;
  },await page.locator(footer).elementHandle());
  await page.locator(footer).evaluate(el=>{
    const link=[...el.querySelectorAll('a')].find(a=>a.textContent.trim()==='Kontakt');
    if(!link||link.pathname!=='/kontakt/')throw Error('contact');
    el.querySelector('[data-mobile-cookie-settings]').click();
  });
  await page.waitForFunction(()=>document.querySelector('#gracz-cookie-consent:not([hidden])'));
  assert(await page.evaluate(()=>{
    document.querySelector('[data-gcc-reject]').click();
    return document.querySelector('#gracz-cookie-consent').hidden && window.GraczCookieConsent.getChoice()==='denied';
  }));

}
(async()=>{
  const name=process.argv[2]||'chromium';
  const browser=await ({chromium,webkit})[name].launch(name==='chromium'?{executablePath:process.env.CHROME||'/usr/bin/google-chrome'}:{});
  const failures=[];
  try {
    let cursor=0;
    async function worker(){
      while(cursor<widths.length){
        const width=widths[cursor++];
        const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
        page.setDefaultTimeout(12000);
        await page.addInitScript(()=>{
          if(location.protocol==='about:')return;
          localStorage.setItem('gracz_cookie_consent_v1',JSON.stringify({value:'denied',expiresAt:Date.now()+86400000}));
          window.oldShellPaint=false;
          function watch(){
            if(document.querySelector('body > header,body > footer,.site-header,.site-footer')?.offsetHeight) window.oldShellPaint=true;
            requestAnimationFrame(watch);
          }
          requestAnimationFrame(watch);
        });
        await page.route('https://**',r=>r.abort());
        // A network abort triggers a WebKit pageerror. Provide the actual
        // paused contract locally while keeping every other external URL blocked.
        await page.route(/^https:\/\/gracz-contact-api\.onrender\.com\/newsletter\/(withdrawal-)?ready$/,r=>
          r.fulfill({json:{ready:false,configured:false,intakePaused:true,schemaReady:false},
            headers:{'access-control-allow-origin':'*'}}));
        await page.goto(www+'/');
        const reference=await snapshot(page);
        for(const url of routes){
          const errors=[];
          const collect=e=>errors.push(e.message);
          page.on('pageerror',collect);
          try {
            await check(page,url,reference);
            assert.deepEqual(errors,[]);
            console.log('PASS',name,width,url);
          } catch(e) {
            failures.push([width,url]);
            console.error('FAIL',name,width,url,errors,String(e.stack).slice(0,540));
          } finally {page.off('pageerror',collect);}
        }
        await page.close();
      }
    }
    // A failed bootstrap, entry or shadow stylesheet must not strand navigation.
    for (const blocked of [
      ['**/assets/global-mobile-boot.js*','**/assets/global-mobile.js*'],
      ['**/assets/global-mobile.js*'],
      ['**/assets/next-mobile-home/home.min.css*'],
    ]) {
      const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      try {
        for (const pattern of blocked) await page.route(pattern, route => route.abort());
        await page.goto(www+'/kontakt/');
        await page.locator('body > header').waitFor({state:'visible',timeout:12000});
        await page.locator('body > footer').waitFor({state:'visible',timeout:12000});
        assert.equal(await page.locator(header).count(),0);
        console.log('PASS legacy fallback',name,blocked.join(','));
      } finally { await page.close(); }
    }
    await Promise.all([worker(),worker(),worker()]);
  } finally {await browser.close();}
  console.log({routes:routes.length,cases:routes.length*widths.length,failed:failures.length});
  if(failures.length)process.exitCode=1;
})();

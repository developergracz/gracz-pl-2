const fs=require('node:fs');
const path=require('node:path');
const {test,expect}=require('@playwright/test');
// Mobile root now redirects to Player Panel. Keep existing legacy UI coverage on the explicit HTML route.
function legacyHomePath(page) {
 return (page.viewportSize()?.width ?? 1280) <= 680 ? '/index.html' : '/';
}


// Approved owner image, not an experimental redesign: exact section hierarchy,
// featured photographs, five game tiles and working real routes.
for(const width of [360,390,768,1366,1920]){
 test('Approved GRACZ NEXT hero layout, '+width+'px',async({browser})=>{
  const context=await browser.newContext({viewport:{width,height:850},deviceScaleFactor:1});
  try{
   const page=await context.newPage();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   await expect(page.locator('#gracz-cookie-consent')).toBeHidden();
   await expect(page.locator('h1')).toHaveCount(1);
   await expect(page.locator('#hero-title')).toHaveText('Polskie Centrum Gracza');
   await expect(page.locator('.r4-hero-motto')).toHaveText('Graj, ucz się, rywalizuj.');
   await expect(page.locator('.r4-hero-claim')).toHaveText('ZOSTAŃ NAJLEPSZYM GRACZEM!');
   await expect(page.locator('.r4-games-grid .r4-game')).toHaveCount(5);
   await expect(page.locator('.r4-shortcuts a')).toHaveCount(5);
   await expect(page.locator('.r4-guides-grid .r4-guide')).toHaveCount(3);
   await expect(page.locator('.r4-updates-grid .r4-update')).toHaveCount(3);
   await expect(page.locator('#spolecznosc')).toContainText('Forum w przygotowaniu');
   await expect(page.locator('#gracz-next')).toContainText('System kont użytkowników jest jeszcze przygotowywany');
   for(const [label,href,academy] of [
    ['Szachy online','https://gracz-contact-api.onrender.com/konto/szachy/','Akademia szachów'],
    ['Warcaby','https://gracz-contact-api.onrender.com/konto/warcaby/','Akademia warcabów'],
    ['Gomoku','https://gracz-contact-api.onrender.com/konto/gomoku/','Akademia gomoku']]){
    const card=page.locator('#nasze-gry .r4-game').filter({has:page.locator('h3',{hasText:label})});
    await expect(card.locator('a.r4-game-play')).toHaveAttribute('href',href);
    await expect(card.locator('a.r4-game-academy')).toContainText(academy);
   }
   for(const label of ['Tysiąc','Poker treningowy']){
    const card=page.locator('#nasze-gry .r4-game').filter({has:page.locator('h3',{hasText:label})});
    await expect(card.locator('button.r4-game-coming')).toBeDisabled();
    await expect(card.locator('button.r4-game-coming')).toHaveText('Wkrótce');
    await expect(card.locator('a.r4-game-academy')).toHaveAttribute('href',/^\/gry\//);
   }
   const form=page.locator('.site-footer form[data-newsletter]');
   await expect(form).toHaveCount(1);
   await expect(form.locator('button[type=submit]')).toBeDisabled();

   for(const asset of ['r4-reference-hero.webp','r4-reference-community.webp','r4-reference-newsletter.webp','home-board-chess.svg','home-board-checkers.svg','home-board-gomoku.svg','home-board-thousand.svg','home-board-poker.svg','r4-game-thousand.webp','r4-game-poker.webp']){
     const response=await page.request.get('/assets/'+asset);
     expect(response.status(),asset).toBe(200);
     expect((await response.body()).length,asset).toBeGreaterThan(1000);
   }
   await page.evaluate(()=>document.fonts.ready);
   const layout=await page.evaluate(()=>{
      const rect=q=>{const e=document.querySelector(q),r=e.getBoundingClientRect();
        return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
      return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
       hero:rect('.r4-hero'),
        card:rect(innerWidth<=680?'.owner-console-board':'.r4-game'),
        footer:rect('.footer-news'),
        legal:rect('.footer-bottom'),
       console:rect('.owner-console'),
       css:getComputedStyle(document.querySelector('.r4-games-grid')).gridTemplateColumns,
       header:rect('.site-header')};
   });
   console.log('R4_LAYOUT '+JSON.stringify(layout));
   expect(layout.scrollWidth).toBeLessThanOrEqual(width+2);
   expect(layout.card.width).toBeGreaterThan(90);
   expect(layout.card.left).toBeGreaterThanOrEqual(-1);
   expect(layout.card.right).toBeLessThanOrEqual(width+2);
   expect(layout.hero.height).toBeGreaterThan(300);
   await expect(page.locator('.owner-console')).toBeVisible();
   await expect(page.locator('.owner-slide[data-owner-slide="warcaby"]')).toBeVisible();
   await expect(page.locator('.r4-hero-actions > a.r4-btn-gold[href="#nasze-gry"]')).toHaveText('Nasze gry');
   if(width<=680){
     await expect(page.locator('.comic-mobile')).toBeHidden();
     await expect(page.locator('.owner-console-board')).toBeVisible();
     expect(layout.card.width).toBeGreaterThan(250);
   }
    expect(layout.footer.bottom,'Newsletter must not overlap legal footer').toBeLessThanOrEqual(layout.legal.top+2);
   await page.evaluate(()=>{for(const el of document.querySelectorAll('main > section'))el.style.contentVisibility='visible';});
   await page.locator('.footer-news').scrollIntoViewIfNeeded();
   // Sticky header must be captured at the top, not where footer scrolling left it.
   await page.evaluate(()=>scrollTo(0,0));
   await page.waitForTimeout(80);
   const filename=path.resolve('test-results/home-r4/full-'+width+'.png');
   fs.mkdirSync(path.dirname(filename),{recursive:true});
   await page.screenshot({path:filename,fullPage:true,animations:'disabled'});
  }finally{await context.close()}
 });
}
test('Header loupe opens the actual search page behind the guest gate',async({page})=>{
 await page.goto(legacyHomePath(page));
 await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
 await page.waitForLoadState('networkidle');
 await expect(page.locator('link[data-gracz-search-style]')).toHaveCount(0);
 await expect(page.locator('.search-btn--desktop')).toHaveAttribute('href','/szukaj/');
 await page.locator('.search-btn--desktop').click();
 await expect(page).toHaveURL(new URL('/szukaj/',page.url()).toString(),{timeout:15000});
 await expect(page.locator('#search-page-app input')).toBeVisible({timeout:15000});
 await expect(page.locator('#search-page-app')).toHaveAttribute('inert','');
 await expect(page.locator('#search-access-layer')).toBeVisible();
 await expect(page.getByRole('dialog',{name:/Nasza wyszukiwarka jest dostępna/})).toBeVisible();
 await expect(page.locator('.search-access-primary')).toHaveAttribute('href','https://gracz-contact-api.onrender.com/konto/?widok=login');
 await expect(page.locator('.search-access-secondary')).toHaveAttribute('href','https://gracz-contact-api.onrender.com/konto/');
 await expect(page.locator('dialog.gracz-search')).toHaveCount(0);
});

test('Search guest gate is responsive and the background stays visible',async({browser})=>{
 fs.mkdirSync(path.resolve('test-results/home-r4'),{recursive:true});
 for(const viewport of [{width:390,height:844},{width:1366,height:768}]){
  const ctx=await browser.newContext({viewport});
  try{
   const page=await ctx.newPage();
   await page.goto('/szukaj/#gate=guest');
   await expect(page.locator('#search-access-layer')).toBeVisible();
   const g=await page.evaluate(()=>{
    const modal=document.querySelector('.search-access-panel').getBoundingClientRect();
    const bg=document.querySelector('#search-page-app').getBoundingClientRect();
    return {left:modal.left,right:modal.right,top:modal.top,bottom:modal.bottom,backgroundWidth:bg.width,viewportWidth:innerWidth};
   });
   expect(g.left).toBeGreaterThanOrEqual(0);
   expect(g.right).toBeLessThanOrEqual(viewport.width+1);
   expect(g.backgroundWidth).toBeGreaterThan(viewport.width*.60);
   expect(await page.locator('#search-page-app').getAttribute('inert')).toBe('');
   await page.screenshot({path:'test-results/home-r4/search-guest-'+viewport.width+'.png',animations:'disabled'});
  }finally{await ctx.close();}
 }
});

test('Verified one-time ticket removes only the guest gate',async({page})=>{
 await page.addInitScript(()=>{
  const actualFetch=window.fetch.bind(window);
  window.fetch=function(url,options){
   if(String(url).endsWith('/auth/search-ticket'))return Promise.resolve(
    new Response(JSON.stringify({ok:true,allowed:true}),{status:200,headers:{'content-type':'application/json'}})
   );
   return actualFetch(url,options);
  };
 });
 await page.goto('/szukaj/#gate='+('a'.repeat(48)));
 await expect(page.locator('#search-access-layer')).toHaveCount(0);
 await expect(page.locator('#search-page-app')).not.toHaveAttribute('inert');
 await expect(page.locator('#search-page-app input')).toBeVisible();
});

// R4 visual-fidelity regression: no clipped header search and the game card is a real link.
test('R4 desktop header search fits and a whole game card navigates', async ({browser}) => {
  for (const width of [1366,1600,1920]) {
    const context=await browser.newContext({viewport:{width,height:850}});
    try {
      const page=await context.newPage();
      await page.goto(legacyHomePath(page));
      await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
      const geometry=await page.evaluate(()=>{
        const rect=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom};};
        const label=document.querySelector('.r4-search-label');
        return {header:rect('.site-header'),nav:rect('.main-nav'),search:rect('.search-btn--desktop'),
          actions:rect('.header-actions'),label:rect('.r4-search-label'),
          labelVisible:getComputedStyle(label).display!=='none',
          heroHeight:document.querySelector('.r4-hero').getBoundingClientRect().height,
          consoleWidth:document.querySelector('.owner-console').getBoundingClientRect().width};
      });
      expect(geometry.actions.r).toBeLessThanOrEqual(width+2);
      expect(geometry.nav.r).toBeLessThanOrEqual(geometry.search.l+3);
      expect(geometry.search.t).toBeGreaterThanOrEqual(geometry.header.t-1);
      expect(geometry.search.b).toBeLessThanOrEqual(geometry.header.b+1);
      if(geometry.labelVisible){
        expect(geometry.label.t).toBeGreaterThanOrEqual(geometry.search.t-1);
        expect(geometry.label.b).toBeLessThanOrEqual(geometry.search.b+1);
        expect(geometry.label.r).toBeLessThanOrEqual(geometry.search.r+1);
      }
      expect(geometry.heroHeight).toBeGreaterThan(500);
      expect(geometry.consoleWidth).toBeGreaterThan(400);
      if(width===1600){
        const game=page.locator('.r4-game').nth(1);
        await expect(game.locator('a.r4-game-play')).toHaveAttribute('href','https://gracz-contact-api.onrender.com/konto/warcaby/');
        await expect(game.locator('a.r4-game-academy')).toHaveAttribute('href','/gry/warcaby/zasady/');
      }
    } finally {await context.close();}
  }
});

test('R4 Newsletter opens its existing Premium dialog, without enabling held signup',async({page})=>{
  await page.goto(legacyHomePath(page));
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  await page.locator('.site-header [data-newsletter-open]').click();
  await expect(page.locator('#newsletter-signup-modal')).toBeVisible({timeout:15000});
  await expect(page.locator('.site-footer form[data-newsletter] button[type=submit]')).toBeDisabled();
});

// The approved artwork must decode cleanly at its explicit 2x SVG render size,
// not just be present as a CSS string or a 200 response.
test('R4 sharpened hero is valid, local, and decoded by Chrome',async({page})=>{
 await page.goto(legacyHomePath(page));
 const result=await page.evaluate(async()=>{
  const im=new Image();im.src='/assets/r4-reference-hero-crisp.svg';await im.decode();
  return {width:im.naturalWidth,height:im.naturalHeight};
 });
 expect(result).toEqual({width:1002,height:474});
 const response=await page.request.get('/assets/r4-reference-hero-crisp.svg');
 expect(response.status()).toBe(200);
 const svg=await response.text();
 expect(svg).toContain('feConvolveMatrix');
 expect(svg).not.toContain('<script');
});


test('Owner Premium: approved console, visible HTML copy and accessible CTAs',async({browser})=>{
 for(const width of [1181,1366,1649,1920]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const hero=page.locator('.owner-accepted-hero');
   await expect(hero).toBeVisible();
   await expect(hero.locator('.owner-console')).toBeVisible();
   await expect(hero.locator('#hero-title')).toHaveText('Polskie Centrum Gracza');
   await expect(hero.locator('.owner-console-panel')).toBeVisible();
   await expect(hero.locator('.owner-slide[data-owner-slide="warcaby"]')).toBeVisible();
   await expect(hero.locator('.owner-bot-person img')).toHaveAttribute('src','/assets/checkers-bot-mila-n1.webp');
   await expect(hero.locator('.r4-hero-actions > a.r4-btn-gold[href="#nasze-gry"]')).toHaveText('Nasze gry');
   await expect(hero.locator('.r4-hero-actions > a[href="/poradniki/"]')).toBeVisible();
   const dims=await hero.evaluate(el=>({hero:el.getBoundingClientRect().toJSON(),panel:el.querySelector('.owner-console').getBoundingClientRect().toJSON(),scroll:document.documentElement.scrollWidth}));
   expect(dims.hero.height).toBeGreaterThan(500);
   expect(dims.panel.width).toBeGreaterThan(400);
   expect(dims.scroll).toBeLessThanOrEqual(width+2);
   if(width===1366){
    await hero.locator('.r4-hero-actions > a.r4-btn-gold[href="#nasze-gry"]').click();
    await expect(page).toHaveURL(/#nasze-gry$/);
   }
  }finally{await context.close()}
 }
});
test('Owner-approved mobile hero links to working games',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const page=await context.newPage();
  await page.goto(legacyHomePath(page));
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  await expect(page.locator('.comic-mobile')).toBeHidden();
  const hero=page.locator('.owner-accepted-hero');
  await expect(hero).toBeVisible();
  await expect(hero.locator('.owner-console-board')).toBeVisible();
  const boardWidth=await hero.locator('.owner-console-board').evaluate(el=>el.getBoundingClientRect().width);
  expect(boardWidth).toBeGreaterThan(250);
  await expect(hero.locator('.owner-square-board[data-owner-slide="warcaby"] .owner-square')).toHaveCount(64);
  await expect(hero.locator('.owner-bot-ad')).toBeVisible();
  for(const [game,href] of [
   ['warcaby','https://gracz-contact-api.onrender.com/konto/warcaby/'],
   ['szachy','https://gracz-contact-api.onrender.com/konto/szachy/'],
   ['gomoku','https://gracz-contact-api.onrender.com/konto/gomoku/']
  ])await expect(hero.locator('.r4-game-cta-stack > a[data-game="'+game+'"]')).toHaveAttribute('href',href);
  await expect(page.locator('.mobile-header-search')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(392);
 }finally{await context.close()}
});

test('Owner R5 compact desktop hierarchy and full community banner', async({browser})=>{
 for(const width of [1366,1600]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const m=await page.evaluate(()=>{
    const rect=(s)=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
    return {hero:rect('.r4-hero'),community:rect('.r4-community'),cVisual:rect('.r4-community-art'),
     guides:rect('.r4-guides'),guide:rect('.r4-guide'),blog:rect('.r4-updates'),
     blogCard:rect('.r4-update'),phone:rect('.r4-phone'),phoneDisplay:getComputedStyle(document.querySelector('.r4-phone')).display,next:rect('.r4-next'),
     image:getComputedStyle(document.querySelector('.r4-guide-photo')).position,
     columns:getComputedStyle(document.querySelector('.r4-guides-grid')).gridTemplateColumns.split(' ').length,
     scrollWidth:document.documentElement.scrollWidth};
   });
   expect(m.scrollWidth).toBeLessThanOrEqual(width+2);
   expect(m.hero.h).toBeGreaterThan(500);
   expect(Math.abs(m.cVisual.x-(m.community.x+m.community.w*.22))).toBeLessThan(3);
   expect(m.cVisual.right).toBeLessThanOrEqual(m.community.right+2);
   expect(Math.abs(m.cVisual.h-m.community.h)).toBeLessThan(3);
   expect(m.guide.h).toBeGreaterThan(400);
   expect(m.guide.h).toBeLessThanOrEqual(512);
   expect(m.image).toBe('absolute');
   expect(m.columns).toBe(3);
   expect(m.phoneDisplay).toBe('none');
   expect(m.blogCard.w).toBeGreaterThan(200);
   await expect(page.locator('.r4-community-tags span')).toHaveCount(2);
   await expect(page.locator('.r4-phone-community')).toContainText('Forum w przygotowaniu');
   await expect(page.locator('.r4-guide[href="/gry/warcaby/zasady/"]')).toBeVisible();
  }finally{await context.close();}
 }
});
test('Owner R5 mobile keeps 2-column Academy and never overflows viewport',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const page=await context.newPage();await page.goto(legacyHomePath(page));
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  const v=await page.evaluate(()=>({
   scroll:document.documentElement.scrollWidth,
   columns:getComputedStyle(document.querySelector('.r4-guides-grid')).gridTemplateColumns.split(' ').length,
   phone:getComputedStyle(document.querySelector('.r4-phone')).display
  }));
  expect(v.scroll).toBeLessThanOrEqual(392);
  expect(v.columns).toBe(1);
  expect(v.phone).toBe('none');
 }finally{await context.close();}
});

test("R16 desktop footer keeps logo aligned and approved full artwork within container — Full Max Premium 2026",async({browser})=>{
 for(const width of [390,768,1366,1600]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const section=page.locator('#newsletter-home.footer-news--fullmax-r1');
   const image=section.locator('.footer-news-fullmax-scene img');
   const form=section.locator('form[data-newsletter]');
   await section.scrollIntoViewIfNeeded();
   await expect(section).toBeVisible();
   await expect(image).toBeVisible();
   await expect.poll(()=>image.evaluate(img=>img.complete&&img.naturalWidth>0),{timeout:15000}).toBe(true);
   await expect(section.locator('#f-news')).toContainText('Bądź na bieżąco');
   await expect(form.locator('input[type=email]')).toBeVisible();
   await expect(form.locator('button[type=submit]')).toBeDisabled();
   const notice=form.locator('.footer-newsletter-status');
   await expect(notice).toContainText('Zapisy do newslettera są tymczasowo niedostępne');
   const state=await section.evaluate(el=>{
    const a=el.getBoundingClientRect();
    const b=el.querySelector('img').getBoundingClientRect();
    const form=el.querySelector('form').getBoundingClientRect();
    return {section:{left:a.left,right:a.right,width:a.width},image:{width:b.width},form:{left:form.left,right:form.right},scroll:document.documentElement.scrollWidth};
   });
   expect(state.scroll).toBeLessThanOrEqual(width+2);
   expect(state.section.left).toBeGreaterThanOrEqual(-2);
   expect(state.section.right).toBeLessThanOrEqual(width+2);
   expect(state.image.width).toBeGreaterThan(100);
   expect(state.form.left).toBeGreaterThanOrEqual(state.section.left-2);
   expect(state.form.right).toBeLessThanOrEqual(state.section.right+2);
  }finally{await context.close();}
 }
});
test('R5 mobile footer retains original brand without duplicate link or overflow',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844}});
 try{
  const page=await context.newPage();await page.goto(legacyHomePath(page));
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  const state=await page.evaluate(()=>({
   scroll:document.documentElement.scrollWidth,
   addedLogo:getComputedStyle(document.querySelector('.footer-signature-logo')).display,
   baseLogo:getComputedStyle(document.querySelector('.site-footer .footer-brand')).display,
   phone:getComputedStyle(document.querySelector('.r4-phone')).display
  }));
  expect(state.scroll).toBeLessThanOrEqual(392);
  expect(state.addedLogo).toBe('none');
  expect(state.baseLogo).not.toBe('none');
  expect(state.phone).toBe('none');
 }finally{await context.close();}
});


test('Full Max Premium community artwork decodes, stays responsive and opens forum info',async({browser})=>{
 for(const width of [390,1366,1600]){
  const context=await browser.newContext({viewport:{width,height:880}});
  try{
   const page=await context.newPage();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const section=page.locator('#spolecznosc');
   const image=section.locator('img.r4-community-art');
   await expect(section.getByRole('heading',{name:'Społeczność GRACZ.PL'})).toBeVisible();
   await image.scrollIntoViewIfNeeded();
   await expect(image).toBeVisible();
   await expect.poll(()=>image.evaluate(img=>img.complete && img.naturalWidth>0)).toBe(true);
   const info=await image.evaluate(async img=>{
    await img.decode();
    const rect=img.getBoundingClientRect();
    return {w:img.naturalWidth,h:img.naturalHeight,displayW:rect.width,src:img.currentSrc,
      fit:getComputedStyle(img).objectFit,overflow:document.documentElement.scrollWidth};
   });
   expect(info.w).toBe(1383);
   expect(info.h).toBe(631);
   expect(info.displayW).toBeGreaterThan(250);
   expect(info.fit).toBe('contain');
   expect(info.src).toContain('gracz-community-owner-accepted-20261028.avif');
   expect(info.overflow).toBeLessThanOrEqual(width+2);
   const button=section.getByRole('button',{name:'Dołącz do rozmowy'});
   await expect(button).toBeVisible();
   await button.click();
   await expect(page.getByRole('dialog')).toBeVisible();
   await expect(page.locator('#modal-title')).toContainText('Forum gracz.pl jest w trakcie budowy');
  }finally{await context.close()}
 }
});

test('Owner R6 blog entries, preview alignment and newsletter behavior match approved lower layout',async({browser})=>{
 for(const width of [390,1366,1600]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const cards=page.locator('#aktualnosci .r4-update');
   await expect(cards).toHaveCount(3);
   await expect(cards.nth(0)).toContainText('Turnieje szachowe');
   await expect(cards.nth(1)).toContainText('Analiza partii szachowych krok po kroku');
   await expect(cards.nth(2)).toContainText('Tysiąc — zasady, taktyka');
   await expect(page.locator('#gracz-next')).toContainText('System kont użytkowników jest jeszcze przygotowywany');
   const geo=await page.evaluate(()=>{
    const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();
      return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
    return {scroll:document.documentElement.scrollWidth,blog:rect('.r4-updates'),
      cards:rect('.r4-updates-grid'),phone:rect('.r4-phone'),next:rect('.r4-next'),
      news:rect('.site-footer .footer-news'),
      phoneDisplay:getComputedStyle(document.querySelector('.r4-phone')).display};
   });
   expect(geo.scroll).toBeLessThanOrEqual(width+2);
   if(width>1180){
    expect(geo.phoneDisplay).toBe('none');
    expect(geo.cards.right).toBeLessThanOrEqual(geo.blog.right+2);
    expect(geo.blog.bottom).toBeLessThanOrEqual(geo.next.top+2);
    expect(Math.abs(geo.news.width-width),'Full Max newsletter spans the entire desktop width').toBeLessThanOrEqual(3);
    expect(Math.abs((geo.news.left+geo.news.right)/2-width/2)).toBeLessThanOrEqual(30);
   }else{
    expect(geo.phoneDisplay).toBe('none');
   }
   const form=page.locator('.site-footer form[data-newsletter]');
   await expect(form).toHaveCount(1);
   await expect(form.locator('button[type=submit]')).toBeDisabled();
   const signup=page.locator('#gracz-next a.r4-btn-gold[href="https://gracz-contact-api.onrender.com/konto/"]');
   await expect(signup).toBeVisible();
   // Account navigation must still work without the homepage JavaScript.
   await page.route('https://gracz-contact-api.onrender.com/konto/',route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Konto gracz.pl</title><h1>Załóż konto w gracz.pl</h1>'}));
   await signup.click();
   await expect(page).toHaveURL('https://gracz-contact-api.onrender.com/konto/');
   // Destination URL is the contract; the live account page is served by a separate Render service.
  }finally{await context.close();}
 }
});

test("R16 displays exact accepted full newsletter artwork with a genuine aligned form — Full Max Premium 2026",async({browser})=>{
 for(const width of [390,768,1366,1600]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const section=page.locator('#newsletter-home.footer-news--fullmax-r1');
   const image=section.locator('.footer-news-fullmax-scene img');
   const form=section.locator('form[data-newsletter]');
   await section.scrollIntoViewIfNeeded();
   await expect(section).toBeVisible();
   await expect(image).toBeVisible();
   await expect.poll(()=>image.evaluate(img=>img.complete&&img.naturalWidth>0),{timeout:15000}).toBe(true);
   await expect(section.locator('#f-news')).toContainText('Bądź na bieżąco');
   await expect(form.locator('input[type=email]')).toBeVisible();
   await expect(form.locator('button[type=submit]')).toBeDisabled();
   const notice=form.locator('.footer-newsletter-status');
   await expect(notice).toContainText('Zapisy do newslettera są tymczasowo niedostępne');
   const state=await section.evaluate(el=>{
    const a=el.getBoundingClientRect();
    const b=el.querySelector('img').getBoundingClientRect();
    const form=el.querySelector('form').getBoundingClientRect();
    return {section:{left:a.left,right:a.right,width:a.width},image:{width:b.width},form:{left:form.left,right:form.right},scroll:document.documentElement.scrollWidth};
   });
   expect(state.scroll).toBeLessThanOrEqual(width+2);
   expect(state.section.left).toBeGreaterThanOrEqual(-2);
   expect(state.section.right).toBeLessThanOrEqual(width+2);
   expect(state.image.width).toBeGreaterThan(100);
   expect(state.form.left).toBeGreaterThanOrEqual(state.section.left-2);
   expect(state.form.right).toBeLessThanOrEqual(state.section.right+2);
  }finally{await context.close();}
 }
});
test("R29 newsletter artwork fits complete desktop viewport without cropping — Full Max Premium 2026",async({browser})=>{
 for(const width of [390,768,1366,1600]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const section=page.locator('#newsletter-home.footer-news--fullmax-r1');
   const image=section.locator('.footer-news-fullmax-scene img');
   const form=section.locator('form[data-newsletter]');
   await section.scrollIntoViewIfNeeded();
   await expect(section).toBeVisible();
   await expect(image).toBeVisible();
   await expect.poll(()=>image.evaluate(img=>img.complete&&img.naturalWidth>0),{timeout:15000}).toBe(true);
   await expect(section.locator('#f-news')).toContainText('Bądź na bieżąco');
   await expect(form.locator('input[type=email]')).toBeVisible();
   await expect(form.locator('button[type=submit]')).toBeDisabled();
   const notice=form.locator('.footer-newsletter-status');
   await expect(notice).toContainText('Zapisy do newslettera są tymczasowo niedostępne');
   const state=await section.evaluate(el=>{
    const a=el.getBoundingClientRect();
    const b=el.querySelector('img').getBoundingClientRect();
    const form=el.querySelector('form').getBoundingClientRect();
    return {section:{left:a.left,right:a.right,width:a.width},image:{width:b.width},form:{left:form.left,right:form.right},scroll:document.documentElement.scrollWidth};
   });
   expect(state.scroll).toBeLessThanOrEqual(width+2);
   expect(state.section.left).toBeGreaterThanOrEqual(-2);
   expect(state.section.right).toBeLessThanOrEqual(width+2);
   expect(state.image.width).toBeGreaterThan(100);
   expect(state.form.left).toBeGreaterThanOrEqual(state.section.left-2);
   expect(state.form.right).toBeLessThanOrEqual(state.section.right+2);
  }finally{await context.close();}
 }
});
test("R21 actual newsletter is full-width on phones and loads real images — Full Max Premium 2026",async({browser})=>{
 for(const width of [390,768,1366,1600]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const section=page.locator('#newsletter-home.footer-news--fullmax-r1');
   const image=section.locator('.footer-news-fullmax-scene img');
   const form=section.locator('form[data-newsletter]');
   await section.scrollIntoViewIfNeeded();
   await expect(section).toBeVisible();
   await expect(image).toBeVisible();
   await expect.poll(()=>image.evaluate(img=>img.complete&&img.naturalWidth>0),{timeout:15000}).toBe(true);
   await expect(section.locator('#f-news')).toContainText('Bądź na bieżąco');
   await expect(form.locator('input[type=email]')).toBeVisible();
   await expect(form.locator('button[type=submit]')).toBeDisabled();
   const notice=form.locator('.footer-newsletter-status');
   await expect(notice).toContainText('Zapisy do newslettera są tymczasowo niedostępne');
   const state=await section.evaluate(el=>{
    const a=el.getBoundingClientRect();
    const b=el.querySelector('img').getBoundingClientRect();
    const form=el.querySelector('form').getBoundingClientRect();
    return {section:{left:a.left,right:a.right,width:a.width},image:{width:b.width},form:{left:form.left,right:form.right},scroll:document.documentElement.scrollWidth};
   });
   expect(state.scroll).toBeLessThanOrEqual(width+2);
   expect(state.section.left).toBeGreaterThanOrEqual(-2);
   expect(state.section.right).toBeLessThanOrEqual(width+2);
   expect(state.image.width).toBeGreaterThan(100);
   expect(state.form.left).toBeGreaterThanOrEqual(state.section.left-2);
   expect(state.form.right).toBeLessThanOrEqual(state.section.right+2);
  }finally{await context.close();}
 }
});
test("R29 approved newsletter image stays fully visible and centered — Full Max Premium 2026",async({browser})=>{
 for(const width of [390,768,1366,1600]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const section=page.locator('#newsletter-home.footer-news--fullmax-r1');
   const image=section.locator('.footer-news-fullmax-scene img');
   const form=section.locator('form[data-newsletter]');
   await section.scrollIntoViewIfNeeded();
   await expect(section).toBeVisible();
   await expect(image).toBeVisible();
   await expect.poll(()=>image.evaluate(img=>img.complete&&img.naturalWidth>0),{timeout:15000}).toBe(true);
   await expect(section.locator('#f-news')).toContainText('Bądź na bieżąco');
   await expect(form.locator('input[type=email]')).toBeVisible();
   await expect(form.locator('button[type=submit]')).toBeDisabled();
   const notice=form.locator('.footer-newsletter-status');
   await expect(notice).toContainText('Zapisy do newslettera są tymczasowo niedostępne');
   const state=await section.evaluate(el=>{
    const a=el.getBoundingClientRect();
    const b=el.querySelector('img').getBoundingClientRect();
    const form=el.querySelector('form').getBoundingClientRect();
    return {section:{left:a.left,right:a.right,width:a.width},image:{width:b.width},form:{left:form.left,right:form.right},scroll:document.documentElement.scrollWidth};
   });
   expect(state.scroll).toBeLessThanOrEqual(width+2);
   expect(state.section.left).toBeGreaterThanOrEqual(-2);
   expect(state.section.right).toBeLessThanOrEqual(width+2);
   expect(state.image.width).toBeGreaterThan(100);
   expect(state.form.left).toBeGreaterThanOrEqual(state.section.left-2);
   expect(state.form.right).toBeLessThanOrEqual(state.section.right+2);
  }finally{await context.close();}
 }
});
test('Approved six-card images are unique and all local assets resolve',async({browser})=>{
 const cards=[
 ['#poradniki-academy .r4-approved-guide-chess','academy-chess-premium-r1.webp'],
 ['#poradniki-academy .r4-approved-guide-checkers','academy-checkers-premium-r1.webp'],
 ['#poradniki-academy .r4-approved-guide-poker','academy-poker-premium-r1.webp'],
 ['#aktualnosci .r4-approved-blog-tournament','gracz-news-tournament-premium-r1.webp'],
 ['#aktualnosci .r4-approved-blog-analysis','gracz-news-analysis-premium-r1.webp'],
 ['#aktualnosci .r4-approved-blog-thousand','gracz-news-thousand-premium-r1.webp']
 ];
 for(const width of [390,768,1366]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const backgrounds=[];
   for(const [selector,filename] of cards){
    const tile=page.locator(selector);
    await expect(tile).toHaveCount(1);
    const bg=await tile.evaluate(el=>getComputedStyle(el).backgroundImage);
    expect(bg).toContain(filename);backgrounds.push(bg);
    const response=await page.request.get('/assets/'+filename);
    expect(response.status(),filename).toBe(200);
    expect((await response.body()).length,filename).toBeGreaterThan(2000);
   }
   expect(new Set(backgrounds).size).toBe(6);
   await expect(page.locator('#poradniki-academy .r4-guide[href="/gry/poker-treningowy/"]')).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+2);
  }finally{await context.close();}
 }
});

test('Approved gallery photo framing, legibility and viewport stability',async({browser})=>{
 for(const width of [390,1366,1920]){
  const ctx=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await ctx.newPage();await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const positions=[
    ['.r4-approved-guide-chess','0%'],['.r4-approved-guide-checkers','0%'],
    ['.r4-approved-guide-poker','0%'],['.r4-approved-blog-tournament','0%'],
    ['.r4-approved-blog-analysis','45%'],['.r4-approved-blog-thousand','94%']
   ];
   for(const [selector,y] of positions){
    const tile=page.locator(selector);await expect(tile).toHaveCount(1);
    const s=await tile.evaluate(el=>({photo:getComputedStyle(el).backgroundImage,position:getComputedStyle(el).backgroundPosition,contrast:getComputedStyle(el).filter}));
    expect(s.photo).toContain(selector.includes('blog-thousand')?'gracz-news-thousand-premium-r1.webp':selector.includes('blog-analysis')?'gracz-news-analysis-premium-r1.webp':selector.includes('blog-')?'gracz-news-tournament-premium-r1.webp':'academy-'+selector.split('-').pop()+'-premium-r1.webp');
    expect(s.position).toContain(selector.includes('blog-')?'0%':y);
    expect(s.contrast).toBe('none');
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+2);
  }finally{await ctx.close();}
 }
});

test('Academy premium graphics stay static, readable and only in Poradniki i Academy',async({browser})=>{
 const files=['academy-chess-premium-r1.webp','academy-checkers-premium-r1.webp','academy-poker-premium-r1.webp'];
 for(const file of files){
  const bytes=fs.readFileSync(path.join(__dirname,'../../maintenance-site/assets',file));
  expect(bytes.subarray(0,4).toString(),file).toBe('RIFF');
  expect(bytes.subarray(8,12).toString(),file).toBe('WEBP');
  expect(bytes.includes(Buffer.from('ANIM')),file+' must not be animated').toBe(false);
 }
 const guides=[
  ['/poradniki/','SZACHY','10 zasad skutecznego rozwoju w szachach'],
  ['/gry/warcaby/zasady/','WARCABY','Strategie w warcabach — od podstaw do zaawansowanych taktyk'],
  ['/gry/poker-treningowy/','POKER','Jak czytać przeciwników w pokerze?']
 ];
 for(const width of [390,1366]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const users=await page.evaluate(()=>[...document.querySelectorAll('body *')]
    .filter(el=>/academy-(chess|checkers|poker)-premium-r1\.webp/.test(getComputedStyle(el).backgroundImage))
    .map(el=>({inAcademy:!!el.closest('#poradniki-academy'),inGames:!!el.closest('#nasze-gry'),cls:el.className})));
   expect(users).toHaveLength(3);
   for(const u of users){expect(u.inAcademy,u.cls).toBe(true);expect(u.inGames,u.cls).toBe(false);}
   const cards=page.locator('#poradniki-academy .r4-guide');
   await expect(cards).toHaveCount(3);
   for(const [i,[href,label,title]] of guides.entries()){
    const card=cards.nth(i);
    await expect(card).toHaveAttribute('href',href);
    await expect(card.locator('.r4-guide-body small')).toHaveText(label);
    await expect(card.locator('.r4-guide-body strong')).toHaveText(title);
    const s=await card.evaluate(a=>{const p=getComputedStyle(a.querySelector('.r4-guide-photo'));
     return {anim:p.animationName,filter:p.filter,transform:p.transform}});
    expect(s).toEqual({anim:'none',filter:'none',transform:'none'});
   }
  }finally{await context.close();}
 }
});

test('Owner Full Max Premium gallery uses large responsive cards and circular links',async({browser})=>{
 for(const width of [390,768,1366,1600]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   await expect(page.locator('#poradniki-academy .r4-guide')).toHaveCount(3);
   await expect(page.locator('#aktualnosci .r4-update')).toHaveCount(3);
   await expect(page.locator('.r4-premium-card-arrow')).toHaveCount(6);
   await expect(page.locator('#poradniki-academy .r4-premium-section-link')).toHaveAttribute('href','/poradniki/');
   await expect(page.locator('#aktualnosci .r4-premium-section-link')).toHaveAttribute('href','/poradniki/');
   await expect(page.locator('#aktualnosci .r4-phone')).toBeHidden();
   const d=await page.evaluate(()=>{
    const rect=sel=>{const r=document.querySelector(sel).getBoundingClientRect();return {h:r.height,bottom:r.bottom}};
    const cols=sel=>getComputedStyle(document.querySelector(sel)).gridTemplateColumns.split(' ').length;
    return {scroll:document.documentElement.scrollWidth,guide:rect('#poradniki-academy .r4-guide'),blog:rect('#aktualnosci .r4-update'),section:rect('#aktualnosci'),guides:cols('#poradniki-academy .r4-guides-grid'),blogs:cols('#aktualnosci .r4-updates-grid'),phone:getComputedStyle(document.querySelector('#aktualnosci .r4-phone')).display};
   });
   const n=width<=680?1:width<=1180?2:3;
   expect(d.guides).toBe(n);expect(d.blogs).toBe(n);
   expect(d.guide.h).toBeGreaterThanOrEqual(width<=680?350:400);
   expect(d.blog.h).toBeGreaterThanOrEqual(width<=680?350:400);
   expect(d.blog.bottom).toBeLessThanOrEqual(d.section.bottom+2);
   expect(d.phone).toBe('none');expect(d.scroll).toBeLessThanOrEqual(width+2);
  }finally{await context.close();}
 }
});

test('Owner-approved sharp Blog photos and Full Max Premium arrows render correctly',async({browser})=>{
 for(const width of [390,1366]){
  const context=await browser.newContext({viewport:{width,height:850}});
  try{
   const page=await context.newPage();await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const cards=page.locator('#aktualnosci .r4-update');
   await expect(cards).toHaveCount(3);
   const expected=[
     'gracz-news-tournament-premium-r1.webp',
     'gracz-news-analysis-premium-r1.webp',
     'gracz-news-thousand-premium-r1.webp'
   ];
   for(let i=0;i<3;i++){
     const card=cards.nth(i),photo=card.locator('.r4-update-photo');
     const arrow=card.locator('.r4-premium-card-arrow');
     await expect(arrow).toBeVisible();
     expect(await arrow.evaluate(el=>getComputedStyle(el).boxShadow)).not.toBe('none');
     expect(await photo.evaluate(el=>getComputedStyle(el).backgroundImage)).toContain(expected[i]);
     expect(await photo.evaluate(el=>getComputedStyle(el).filter)).toBe('none');
     const response=await page.request.get('/assets/'+expected[i]);
     expect(response.status(),expected[i]).toBe(200);
     const bytes=(await response.body()).length;expect(bytes).toBeGreaterThan(i===0?25000:10000);if(i>0)expect(bytes).toBeLessThan(65000);
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+2);
  }finally{await context.close();}
 }
});

test('Approved Tysiac illustration loads without duplicated text',async({browser})=>{
 for(const width of [390,1366]){
  const ctx=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await ctx.newPage();await page.goto(legacyHomePath(page));
   const card=page.locator('#aktualnosci .r4-update').nth(2);
   const photo=card.locator('img.r4-approved-blog-thousand');
   await expect(photo).toHaveAttribute('src','/assets/gracz-news-thousand-premium-r1.webp');
   await expect(photo).toHaveAttribute('alt','');
   await expect(photo).toHaveAttribute('loading','lazy');
   await photo.scrollIntoViewIfNeeded();
   await expect.poll(async()=>photo.evaluate(el=>el.naturalWidth)).toBe(720);
   await expect(photo).toHaveCSS('object-fit','cover');
   await expect(card.locator('.r4-update-body strong')).toHaveText('Tysiąc — zasady, taktyka i najważniejsze wskazówki');
   const response=await page.request.get('/assets/gracz-news-thousand-premium-r1.webp');
   expect(response.status()).toBe(200);
   expect((await response.body()).length).toBeGreaterThan(10000);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+2);
  }finally{await ctx.close();}
 }
});

// The two approved static illustrations load as real files; card text remains HTML.
test('Two illustrated Academy news scenes load as native images without duplicate card copy',async({browser})=>{
 for(const width of [390,1366]){
  const ctx=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await ctx.newPage();await page.goto(legacyHomePath(page));
   for(const [selector,filename] of [
    ['.r4-approved-blog-analysis','gracz-news-analysis-premium-r1.webp'],
    ['.r4-approved-blog-thousand','gracz-news-thousand-premium-r1.webp']
   ]){
    const photo=page.locator('#aktualnosci img'+selector);
    await expect(photo).toHaveCount(1);
    await expect(photo).toHaveAttribute('src','/assets/'+filename);
    await expect(photo).toHaveAttribute('alt','');
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(async()=>photo.evaluate(el=>el.naturalWidth)).toBe(720);
    await expect(photo).toHaveCSS('object-fit','cover');
   }
   await expect(page.locator('#aktualnosci .r4-update-body')).toHaveCount(3);
   await expect(page.locator('#aktualnosci .r4-premium-card-arrow')).toHaveCount(3);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+2);
  }finally{await ctx.close();}
 }
});


test('Premium Academy and Blog circular CTA arrows remain centered at mobile and desktop widths',async({browser})=>{
 for(const width of [390,768,1366]){
  const ctx=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await ctx.newPage();await page.goto(legacyHomePath(page));
   const arrows=page.locator('#poradniki-academy .r4-premium-card-arrow, #aktualnosci .r4-premium-card-arrow');
   await expect(arrows).toHaveCount(6);
   for(const arrow of await arrows.all()){
    const m=await arrow.evaluate(el=>{
     const css=getComputedStyle(el),box=el.getBoundingClientRect();
     const range=document.createRange();range.selectNodeContents(el);
     const glyph=range.getBoundingClientRect();
     return {display:css.display,justify:css.justifyContent,align:css.alignItems,
       padding:css.padding,gap:css.gap,width:box.width,height:box.height,
       deltaX:Math.abs((glyph.left+glyph.width/2)-(box.left+box.width/2)),
       deltaY:Math.abs((glyph.top+glyph.height/2)-(box.top+box.height/2))};
    });
    expect(m.display).toBe('flex');expect(m.justify).toBe('center');expect(m.align).toBe('center');
    expect(m.padding).toBe('0px');expect(m.gap).toBe('0px');
    expect(Math.abs(m.width-m.height)).toBeLessThanOrEqual(1);
    expect(m.deltaX).toBeLessThanOrEqual(3);expect(m.deltaY).toBeLessThanOrEqual(3);
   }
  }finally{await ctx.close();}
 }
});


test('Gracz.pl board thumbnails load and display in all three premium game cards',async({browser})=>{
 for(const width of [390,1366]){
  const ctx=await browser.newContext({viewport:{width,height:850}});
  try{
   const page=await ctx.newPage();await page.goto(legacyHomePath(page));
   for(const [klass,file] of [['r4-img-chess','home-board-chess.svg'],['r4-img-checkers','home-board-checkers.svg'],['r4-img-gomoku','home-board-gomoku.svg']]){
    const photo=page.locator('#nasze-gry .r4-game-image.'+klass);
    await expect(photo).toHaveCount(1);
    await expect.poll(async()=>photo.evaluate(el=>getComputedStyle(el).backgroundImage)).toContain('/assets/'+file);
    const response=await page.request.get('/assets/'+file);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('image/svg+xml');
    expect((await response.body()).length).toBeGreaterThan(5000);
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+2);
  }finally{await ctx.close();}
 }
});

// Approved hero previews show realistic movements, then change scenes (12/12/12/6 seconds).
test('Approved hero animates game moves and rotates four scenes, then resets',async({browser})=>{
 const steps=[
  ['warcaby','Zagraj w warcaby','https://gracz-contact-api.onrender.com/konto/warcaby/',12000,'Mila','N1','checkers-bot-mila-n1.webp'],
  ['szachy','Zagraj w szachy','https://gracz-contact-api.onrender.com/konto/szachy/',12000,'Kaja','T1','checkers-bot-kaja-t1.webp'],
  ['gomoku','Zagraj w gomoku','https://gracz-contact-api.onrender.com/konto/gomoku/',12000,'Sara','E1','checkers-bot-sara-e1.webp'],
  ['soon','Poznaj kolejne gry','/gry/',6000,'Wiktor','A1','checkers-bot-wiktor-a1.webp'],
  ['warcaby','Zagraj w warcaby','https://gracz-contact-api.onrender.com/konto/warcaby/',12000,'Mila','N1','checkers-bot-mila-n1.webp']
 ];
 for(const width of [390,768,1366,1920]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();
   await page.clock.install();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const hero=page.locator('.owner-accepted-hero');
   for(const selector of ['#hero-title','.r4-hero-motto','.r4-hero-claim','.r4-hero-description'])
    await expect(page.locator(selector)).toBeVisible();
   await expect(page.locator('.owner-square-board[data-owner-slide="warcaby"] .owner-square')).toHaveCount(64);
   await expect(page.locator('.owner-square-board[data-owner-slide="szachy"] .owner-square')).toHaveCount(64);
   await expect(page.locator('.owner-piece')).toHaveCount(24);
   await expect(page.locator('.owner-chess-piece')).toHaveCount(32);
   await expect(page.locator('.owner-chess-piece svg.chess-piece')).toHaveCount(32);
   await expect(page.locator('.owner-chess-piece svg.chess-piece[data-piece="K"]')).toHaveCount(1);
   await expect(page.locator('.owner-piece.black')).toHaveCount(12);
   await expect(page.locator('.owner-gomoku-cell')).toHaveCount(225);
   await expect(page.locator('.owner-gomoku-cell.star')).toHaveCount(9);
   await expect(page.locator('.owner-gomoku-cell.edge-top')).toHaveCount(15);
   const crown=hero.locator('.owner-crown');
   await expect(crown).toBeVisible();
   await expect(crown).toHaveAttribute('src','/assets/gracz-crown-premium.svg');
   await expect(hero.locator('.owner-clocks > div').first().locator('small')).toHaveText('Zagraj z botem');
   const crownPosition=await hero.evaluate(el=>{
     const wrap=el.querySelector('.r4-hero-rule').getBoundingClientRect();
     const img=el.querySelector('.owner-crown');
     const box=img.getBoundingClientRect();
     return {offset:Math.abs((wrap.left+wrap.width/2)-(box.left+box.width/2)),
       transform:getComputedStyle(img).transform};
   });
   expect(crownPosition.offset).toBeLessThanOrEqual(2);
   expect(crownPosition.transform).toBe('none');
   const stage=await page.locator('.owner-console').boundingBox();
   for(const [i,[slide,label,href,duration,botName,botId,botAsset]] of steps.entries()){
    await expect(hero).toHaveAttribute('data-hero-slide',slide);
    await expect(hero.locator('.owner-bot-name')).toHaveText(botName+' · '+botId);
    await expect(hero.locator('.owner-bot-greeting')).toHaveText('Jestem '+botName+', zagraj ze mną!');
    await expect(hero.locator('.owner-clock-bot-name')).toHaveText(botName);
    const clockFaces=hero.locator('.owner-clocks b');
    // Clocks start at 07:00 on each new scene and tick during the demo.
    // Assertions must not wait for an exact instant after they have started.
    await expect(clockFaces.nth(0)).toHaveText(/^0[0-7]:[0-5][0-9]$/);
    await expect(clockFaces.nth(1)).toHaveText(/^0[0-7]:[0-5][0-9]$/);
    if(slide==='soon'){
      await expect(clockFaces.nth(0)).toHaveText('07:00');
      await expect(clockFaces.nth(1)).toHaveText('07:00');
    }
    if(slide==='soon'){
      await expect(hero.locator('.owner-bot-ad')).toBeHidden();
      const subscribe=hero.locator('.owner-newsletter-promo');
      await expect(subscribe).toBeVisible();
      await expect(subscribe.getByRole('button',{name:'Zapisz się do newslettera'})).toBeVisible();
      await expect(subscribe).toContainText('Zapisy są obecnie chwilowo wstrzymane.');
      await expect(hero.locator('.owner-soon-crown')).toHaveCount(0);
      const fontSize=await hero.locator('.owner-soon strong').evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
      expect(fontSize).toBeGreaterThanOrEqual(30);
    } else {
      await expect(hero.locator('.owner-newsletter-promo')).toBeHidden();
    const photo=hero.locator('.owner-bot-person img');
    await expect(photo).toHaveAttribute('src','/assets/'+botAsset);
    await expect(photo).toHaveAttribute('alt',botName+' ('+botId+') — bot GRACZ.PL');
    await expect(photo).toBeVisible();
    if(slide==='gomoku') {
      const offset=await photo.evaluate(el=>getComputedStyle(el).transform);
      expect(offset).not.toBe('none');
    }
    // The Gomoku bot and all other portraits must stay within the same frame,
    // with the greeting positioned below the full-body image on every viewport.
    const portrait=await hero.evaluate(el=>{
      const frame=el.querySelector('.owner-bot-person').getBoundingClientRect();
      const picture=el.querySelector('.owner-bot-person img').getBoundingClientRect();
      const greeting=el.querySelector('.owner-bot-greeting').getBoundingClientRect();
      return {left:picture.left-frame.left,right:frame.right-picture.right,
        top:picture.top-frame.top,bottom:frame.bottom-greeting.bottom,
        gap:greeting.top-picture.bottom,fit:getComputedStyle(el.querySelector('.owner-bot-person img')).objectFit};
    });
    expect(portrait.left).toBeGreaterThanOrEqual(-2);
    expect(portrait.right).toBeGreaterThanOrEqual(-2);
    expect(portrait.top).toBeGreaterThanOrEqual(-2);
    expect(portrait.bottom).toBeGreaterThanOrEqual(-2);
    expect(portrait.gap).toBeGreaterThanOrEqual(-2);
    expect(portrait.fit).toBe('contain');
    }
    const active=page.locator('.r4-game-cta-stack > a').filter({visible:true});
    await expect(active).toHaveCount(1);
    await expect(active).toHaveText(label);
    await expect(active).toHaveAttribute('href',href);
    const board=hero.locator('.owner-slide[data-owner-slide="'+slide+'"]');
    await expect(board).toBeVisible();
    const chat=hero.locator('.owner-chat-input');
    if(slide==='soon'){
      await expect(chat).toHaveText('Więcej gier już wkrótce! Odkryj nasz newsletter.');
    } else {
      const gameName={warcaby:'warcaby',szachy:'szachy',gomoku:'gomoku'}[slide];
      await expect(chat).toHaveText('Cześć! Jestem '+botName+', chętnie z Tobą zagram w '+gameName+'.');
    }
    if(i===steps.length-1) {
      // New cycle begins with the original 24 pawns, including captured ones.
      await expect(hero.locator('.owner-piece')).toHaveCount(24);
      // The next cycle may have made its first move; restored white pieces remain present.
       await expect(hero.locator('.owner-slide[data-owner-slide="warcaby"] .owner-piece.white')).toHaveCount(12);
    }
    if(slide!=='soon'){
      await page.clock.runFor(2200);
      await expect(chat).toHaveClass(/owner-chat-flash/);
      await expect(board).toHaveAttribute('data-preview-moves',/^[1-8]$/);
      if(slide==='warcaby'){
        await expect(board.locator('.owner-square').nth(35).locator('.owner-piece.white')).toHaveCount(1);
        await expect(board.locator('.owner-piece')).toHaveCount(24);
      }
      if(slide==='szachy'){
        await expect(board.locator('.owner-square').nth(36).locator('.owner-chess-piece.white')).toHaveCount(1);
        await expect(board.locator('.owner-chess-piece')).toHaveCount(32);
      }
      if(slide==='gomoku'){
        await expect(board.locator('.owner-gomoku-cell').nth(82).locator('.owner-gomoku-stone.white')).toHaveCount(1);
      }
      await expect(hero.locator('.owner-panel-caption')).toContainText('ruch pokazowy ');
      expect(await clockFaces.allTextContents()).not.toEqual(['07:00','07:00']);
      await expect(hero.locator('.owner-clocks > div').first()).toHaveClass(/owner-clock-active/);
    }
    // Browser fractional grid tracks can round by <1px between scenes.
    // Verify visually stable dimensions instead of exact fractional equality.
    const afterStage=await page.locator('.owner-console').boundingBox();
    for(const key of ['x','y','width','height'])
      expect(Math.abs(afterStage[key]-stage[key]),key+' must not jump between scenes').toBeLessThanOrEqual(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+2);
    if(i<steps.length-1) await page.clock.runFor(duration-(slide==='soon'?0:2200));
   }
   // The loop successfully restarted and the new demo is advancing.
   await expect(hero).toHaveAttribute('data-hero-slide','warcaby');
   await expect(hero.locator('.owner-slide[data-owner-slide="warcaby"]')).toHaveAttribute('data-preview-moves',/^[1-7]$/);
  }finally{await context.close()}
 }
});

test('Hero preview pause blocks both movements and board changes',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:900},reducedMotion:'no-preference'});
 try{
  const page=await context.newPage();
  await page.clock.install();
  await page.goto(legacyHomePath(page));
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  const hero=page.locator('.owner-accepted-hero');
  const board=hero.locator('.owner-slide[data-owner-slide="warcaby"]');
  await page.clock.runFor(2600);
  await expect(board).toHaveAttribute('data-preview-moves',/^[1-7]$/);
  const toggle=hero.locator('.portal-rotation-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed','true');
  const frozen=Number(await board.getAttribute('data-preview-moves'));
  const frozenClocks=await hero.locator('.owner-clocks b').allTextContents();
  expect(frozen).toBeGreaterThanOrEqual(1);
  expect(frozen).toBeLessThan(7);
  await page.clock.runFor(25000);
  await expect(hero).toHaveAttribute('data-hero-slide','warcaby');
  expect(Number(await board.getAttribute('data-preview-moves'))).toBe(frozen);
  expect(await hero.locator('.owner-clocks b').allTextContents()).toEqual(frozenClocks);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed','false');
  await page.clock.runFor(2700);
  expect(Number(await board.getAttribute('data-preview-moves'))).toBeGreaterThan(frozen);
 }finally{await context.close()}
});
test('Five premium game cards: linked live games and disabled upcoming games remain compact',async({browser})=>{
 for(const width of [390,768,1366,1600]){
  const context=await browser.newContext({viewport:{width,height:900}});
  try{
   const page=await context.newPage();await page.goto(legacyHomePath(page));
   if(width<=680){
     await expect(page.locator('.owner-console-board')).toBeVisible();
     for(const [game,href] of [
       ['warcaby','https://gracz-contact-api.onrender.com/konto/warcaby/'],
       ['szachy','https://gracz-contact-api.onrender.com/konto/szachy/'],
       ['gomoku','https://gracz-contact-api.onrender.com/konto/gomoku/']
     ]) await expect(page.locator('.r4-game-cta-stack > a[data-game="'+game+'"]')).toHaveAttribute('href',href);
     expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+2);
     continue;
   }
   const cards=page.locator('#nasze-gry .r4-game-premium');
   await expect(cards).toHaveCount(5);
   await expect(cards.locator('a.r4-game-play')).toHaveCount(3);
   await expect(cards.locator('button.r4-game-coming:disabled')).toHaveCount(2);
   await expect(cards.locator('a.r4-game-academy')).toHaveCount(5);
   const measured=await page.evaluate(()=>({
    sw:document.documentElement.scrollWidth,
    cards:[...document.querySelectorAll('#nasze-gry .r4-game-premium')].map(e=>{
     const r=e.getBoundingClientRect();return {h:r.height,l:r.left,r:r.right};
    }),
    images:[...document.querySelectorAll('#nasze-gry .r4-game-premium .r4-game-image')].map(e=>getComputedStyle(e).backgroundImage)
   }));
   expect(measured.sw).toBeLessThanOrEqual(width+2);
   expect(measured.cards.every(c=>c.l>=-1&&c.r<=width+2&&c.h>235)).toBe(true);
   expect(measured.images[3]).toContain('home-board-thousand.svg');
   expect(measured.images[4]).toContain('home-board-poker.svg');
   if(width>=1366)expect(Math.max(...measured.cards.map(c=>c.h))).toBeLessThan(415);
  }finally{await context.close();}
 }
});

// Decodes a PNG screenshot in a blank page and walks inward from every edge of the
// preview over a pure magenta test backdrop: each row and column must reach the solid
// gold frame before meeting any turquoise-tinted pixel (blue above red). Anti-aliased
// gold blended with magenta keeps red >= blue, so it is allowed on the way in.
async function previewEdgeScan(context,png){
 const page=await context.newPage();
 try{
  return await page.evaluate(async b64=>{
   const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();
   const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
   const g=c.getContext('2d');g.drawImage(img,0,0);
   const {data,width:w,height:h}=g.getImageData(0,0,c.width,c.height);
   const px=(x,y)=>{const k=(y*w+x)*4;return [data[k],data[k+1],data[k+2]];};
   const magenta=([r,g,b])=>r>=250&&b>=250&&g<=5;
   const bad=[];let edges=0;
   const walk=(x,y,dx,dy)=>{
    for(;x>=0&&y>=0&&x<w&&y<h;x+=dx,y+=dy){
     const [r,g,b]=px(x,y);
     if(r>=250&&b>=250&&g<=5)continue;
     if(r>=120&&g>=100&&r-b>=20){edges++;return;}
     if(b-r>2){bad.push([x,y,r,g,b]);return;}
    }
    bad.push([x,y,'no gold frame']);
   };
   for(let y=0;y<h;y++){walk(0,y,1,0);walk(w-1,y,-1,0);}
   for(let x=0;x<w;x++){walk(x,0,0,1);walk(x,h-1,0,-1);}
   return {w,h,edges,badCount:bad.length,bad:bad.slice(0,8),
    corners:[px(0,0),px(w-1,0),px(0,h-1),px(w-1,h-1)].every(magenta)};
  },png.toString('base64'));
 }finally{await page.close();}
}

test('Chess console hover preview shows the Owner image enlarged, in view and without shifting cards',async({browser})=>{
 fs.mkdirSync(path.resolve('test-results/home-r4'),{recursive:true});
 for(const [width,height,dpr] of [[1366,768,1],[1920,1080,2],[1024,768,1]]){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:dpr});
  try{
   const page=await context.newPage();await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   const card=page.locator('#nasze-gry .r4-game-chess');
   const thumb=card.locator('.r4-img-chess');
   const preview=card.locator('.r4-game-preview');
   const image=preview.locator('img');
   await expect(image).toHaveAttribute('src','/assets/home-chess-console-preview.webp');
   await expect(image).toHaveAttribute('alt',/Szachy online/);
   await expect(card.locator('a.r4-game-play')).toHaveAttribute('href','https://gracz-contact-api.onrender.com/konto/szachy/');
   await expect(card.locator('a.r4-game-academy')).toHaveAttribute('href','/poradniki/');
   await expect(preview.locator('a,button,[tabindex]')).toHaveCount(0);
   await expect(preview).toBeHidden();
   await thumb.scrollIntoViewIfNeeded();
   const cards=()=>page.locator('#nasze-gry .r4-game-premium').evaluateAll(els=>els.map(e=>{
    const r=e.getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round).join(',');}).join('|'));
   const before=await cards();
   await thumb.hover();
   await expect(preview).toBeVisible();
   await expect.poll(()=>preview.evaluate(e=>getComputedStyle(e).opacity)).toBe('1');
   await expect.poll(()=>image.evaluate(i=>i.complete?i.naturalWidth:0)).toBeGreaterThan(0);
   const m=await page.evaluate(()=>{
    const p=document.querySelector('#nasze-gry .r4-game-chess .r4-game-preview'),i=p.querySelector('img');
    const r=p.getBoundingClientRect(),ir=i.getBoundingClientRect(),s=getComputedStyle(p);
    return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height,
     gaps:[ir.left-r.left,ir.top-r.top,r.right-ir.right,r.bottom-ir.bottom],
     boxRatio:ir.width/ir.height,natural:[i.naturalWidth,i.naturalHeight],
     pad:[s.paddingTop,s.paddingRight,s.paddingBottom,s.paddingLeft],
     border:[s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth],
     bg:s.backgroundColor,bgImage:s.backgroundImage,shadow:s.boxShadow,outline:s.outlineStyle,
     overflow:s.overflow,radius:[s.borderTopLeftRadius,s.borderTopRightRadius,s.borderBottomRightRadius,s.borderBottomLeftRadius],
     pe:s.pointerEvents,sw:document.documentElement.scrollWidth};
   });
   expect(m.w).toBeGreaterThanOrEqual(500);
   expect(m.w).toBeLessThanOrEqual(600);
   expect(m.l).toBeGreaterThanOrEqual(0);
   expect(m.r).toBeLessThanOrEqual(width);
   expect(m.t).toBeGreaterThanOrEqual(0);
   expect(m.b).toBeLessThanOrEqual(height);
   // Owner image cropped exactly to the outer gold frame; proportions preserved.
   expect(m.natural).toEqual([588,329]);
   expect(Math.abs(m.boxRatio-588/329)).toBeLessThan(0.01);
   // The image fills the popup: no padding, frame, backdrop, shadow or empty margins.
   for(const gap of m.gaps)expect(Math.abs(gap)).toBeLessThan(0.6);
   expect(m.pad).toEqual(['0px','0px','0px','0px']);
   expect(m.border).toEqual(['0px','0px','0px','0px']);
   expect(m.bg).toBe('rgba(0, 0, 0, 0)');
   expect(m.bgImage).toBe('none');
   expect(m.shadow).toBe('none');
   expect(m.outline).toBe('none');
   expect(m.overflow).toBe('hidden');
   for(const radius of m.radius)expect(parseFloat(radius)).toBeGreaterThan(0);
   expect(m.pe).toBe('none');
   expect(m.sw).toBeLessThanOrEqual(width);
   expect(await cards()).toBe(before);
   await page.screenshot({path:'test-results/home-r4/chess-hover-preview-'+width+'.png',animations:'disabled',
    clip:{x:Math.max(0,m.l-24),y:Math.max(0,m.t-24),width:Math.min(width,m.r+24)-Math.max(0,m.l-24),height:Math.min(height,m.b+24)-Math.max(0,m.t-24)}});
   // PASS criterion: paint everything around the image magenta (test-only), then no
   // turquoise backdrop may appear between the popup edge and the outer gold frame.
   await preview.evaluate(p=>{
    p.style.setProperty('background','#f0f','important');
    p.style.setProperty('box-shadow','0 0 0 48px #f0f','important');
   });
   const shot=await page.screenshot({clip:{x:m.l,y:m.t,width:m.w,height:m.h},animations:'disabled'});
   await preview.evaluate(p=>{p.style.removeProperty('background');p.style.removeProperty('box-shadow');});
   const scan=await previewEdgeScan(context,shot);
   expect(scan.w).toBeGreaterThanOrEqual(Math.floor(m.w*dpr)-1);
   expect(scan.corners).toBe(true);
   expect(Math.abs(scan.edges-2*(scan.w+scan.h)),'gold border rasterization tolerance (2px)').toBeLessThanOrEqual(2);
   // DPR rounding can sample x=-1 or x=imageWidth outside the clipped PNG.
   // Gold-frame integrity remains strict for all pixels within the actual crop.
   const interiorBad=scan.bad.filter(([x,y])=>x>=0 && x<scan.w && y>=0 && y<scan.h);
   expect(interiorBad,'turquoise or non-gold pixels inside the gold frame').toEqual([]);
   await page.mouse.move(width-4,height-4);
   await expect(preview).toBeHidden();
   await card.locator('a.r4-game-play').scrollIntoViewIfNeeded();
   const play=await card.locator('a.r4-game-play').boundingBox();
   expect(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.closest('a')?.className,[play.x+play.width/2,play.y+play.height/2])).toBe('r4-game-play');
  }finally{await context.close();}
 }
});

test('Chess console hover preview stays off on touch devices without overflow',async({browser})=>{
 for(const [width,height] of [[390,844],[1024,768]]){
  const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true});
  try{
   const page=await context.newPage();await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   if(width<=680){
     await expect(page.locator('.owner-console-board')).toBeVisible();
     await expect(page.locator('.r4-game-cta-stack > a[data-game="szachy"]'))
       .toHaveAttribute('href','https://gracz-contact-api.onrender.com/konto/szachy/');
     expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+2);
     continue;
   }
   const card=page.locator('#nasze-gry .r4-game-chess');
   await card.locator('.r4-img-chess').tap();
   await expect(card.locator('.r4-game-preview')).toBeHidden();
   await expect(card.locator('a.r4-game-play')).toBeVisible();
   await expect(card.locator('a.r4-game-academy')).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+2);
  }finally{await context.close();}
 }
});

// A transformed piece must be above neighbouring squares during its animation.
test('Moving chess pieces and checkers stay on top of the board',async({browser})=>{
 const context=await browser.newContext({viewport:{width:1366,height:900},reducedMotion:'no-preference'});
 try{
  const page=await context.newPage();
  await page.clock.install();
  await page.goto(legacyHomePath(page));
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  const hero=page.locator('.owner-accepted-hero');
  await page.clock.runFor(980);
  const target=hero.locator('.owner-slide[data-owner-slide="warcaby"] .owner-square').nth(35);
  await expect(target).toHaveClass(/preview-moving-cell/);
  await expect(target.locator('.owner-piece')).toHaveClass(/preview-moving-piece/);
  const z=await target.evaluate(el=>Number.parseInt(getComputedStyle(el).zIndex,10));
  expect(z).toBeGreaterThan(10);
  await page.clock.runFor(12000-980);
  await expect(hero).toHaveAttribute('data-hero-slide','szachy');
  await page.clock.runFor(980);
  const chess=hero.locator('.owner-slide[data-owner-slide="szachy"] .owner-square').nth(36);
  await expect(chess).toHaveClass(/preview-moving-cell/);
  await expect(chess.locator('.owner-chess-piece')).toHaveClass(/preview-moving-piece/);
  expect(await chess.evaluate(el=>Number.parseInt(getComputedStyle(el).zIndex,10))).toBeGreaterThan(10);
 }finally{await context.close()}
});

test('Coming-soon newsletter uses existing consent-gated signup modal',async({page})=>{
 await page.clock.install();
 // This test advances an animated carousel; do not depend on the CI host's
 // ambient prefers-reduced-motion setting (the site intentionally respects it).
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.goto(legacyHomePath(page));
 await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
 // The carousel pauses while game CTAs are hovered; after dismissing cookies,
 // move the pointer away so screen size cannot accidentally pause this test.
 await page.mouse.move(0,0);
 const hero=page.locator('.owner-accepted-hero');
 await page.clock.runFor(36050);
 await expect(hero).toHaveAttribute('data-hero-slide','soon');
 await expect(hero.locator('.owner-bot-ad')).toBeHidden();
 const button=hero.locator('.owner-newsletter-promo [data-newsletter-open]');
 await expect(button).toBeVisible();
 await button.click();
 const modal=page.locator('#newsletter-signup-modal');
 await expect(modal).toBeVisible();
 await expect(modal).toContainText('Zapisy do newslettera są tymczasowo niedostępne.');
 await modal.locator('[data-newsletter-signup-close]').first().click();
 await expect(modal).toBeHidden();
});


test('Four homepage console scenes have a visual capture on desktop and phone',async({browser})=>{
 for(const width of [390,1366]){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'no-preference',deviceScaleFactor:1});
  try{
   const page=await context.newPage();
   await page.clock.install();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   await page.evaluate(()=>document.fonts.ready);
   const hero=page.locator('.owner-accepted-hero');
   const scenes=[['warcaby',0],['szachy',12050],['gomoku',24050],['soon',36050]];
   let last=0;
   for(const [scene,time] of scenes){
    if(time>last) await page.clock.runFor(time-last);
    last=time;
    await expect(hero).toHaveAttribute('data-hero-slide',scene);
    const board=hero.locator('.owner-slide[data-owner-slide="'+scene+'"]');
    await expect(board).toBeVisible();
    const consoleView=hero.locator('.owner-console');
    const rect=await consoleView.boundingBox();
    expect(rect?.width??0).toBeGreaterThan(250);
    const filename=path.resolve('test-results/home-r4/console-'+scene+'-'+width+'.png');
    fs.mkdirSync(path.dirname(filename),{recursive:true});
    await consoleView.screenshot({path:filename,animations:'disabled'});
   }
  }finally{await context.close()}
 }
});


test('R917 compact laptop viewport fits the entire home console without clipping',async({browser})=>{
 const context=await browser.newContext({viewport:{width:1649,height:784},deviceScaleFactor:1,reducedMotion:'no-preference'});
 try{
  const page=await context.newPage();
  await page.clock.install();
  await page.goto(legacyHomePath(page));
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  await page.evaluate(()=>document.fonts.ready);
  const hero=page.locator('.owner-accepted-hero');
  for(const [slide,time] of [['warcaby',0],['gomoku',24050],['soon',36050]]){
   if(time)await page.clock.runFor(time===24050?24050:12000);
   await expect(hero).toHaveAttribute('data-hero-slide',slide);
   const dims=await page.evaluate(()=>{
    const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height,width:r.width};};
    return {height:window.innerHeight,hero:rect('.owner-accepted-hero'),console:rect('.owner-console'),
      board:rect('.owner-console-board'),panel:rect('.owner-console-panel')};
   });
   const filename=path.resolve('test-results/home-r4/viewport-'+slide+'-1649x784.png');
   fs.mkdirSync(path.dirname(filename),{recursive:true});
   await page.screenshot({path:filename,animations:'disabled'});
   expect(dims.console.bottom,JSON.stringify(dims)).toBeLessThanOrEqual(dims.height-2);
   expect(dims.hero.bottom,JSON.stringify(dims)).toBeLessThanOrEqual(dims.height+2);
   expect(Math.abs(dims.board.height-dims.board.width),'Board must remain square').toBeLessThanOrEqual(2);
  }
 }finally{await context.close()}
});

test('R917 fourth scene search opens existing SEARCH R3 with the typed question',async({browser})=>{
 const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'no-preference'});
 try{
  const page=await context.newPage();
  await page.clock.install();
  await page.goto(legacyHomePath(page));
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  await page.clock.runFor(36050);
  const hero=page.locator('.owner-accepted-hero');
  await expect(hero).toHaveAttribute('data-hero-slide','soon');
  const form=hero.locator('form[data-hero-search-form]');
  await expect(form).toBeVisible();
  await expect(hero.locator('.owner-newsletter-promo h2')).toHaveText('Skorzystaj z naszej inteligentnej wyszukiwarki');
  await expect(hero.locator('.owner-hero-newsletter [data-newsletter-open]')).toBeVisible();
  await form.locator('input[name="q"]').fill('jak grać w gomoku');
  await form.getByRole('button',{name:'Szukaj'}).click();
  await expect(page).toHaveURL(/\/szukaj\/\?q=/);
  expect(new URL(page.url()).searchParams.get('q')).toBe('jak grać w gomoku');
  await expect(page.locator('#search-page-app')).toHaveAttribute('inert','');
 }finally{await context.close()}
});


test('PR918 native Gomoku 2px intersections and enlarged responsive console',async({browser})=>{
 for(const width of [390,1649]){
  const context=await browser.newContext({viewport:{width,height:width===1649?784:900},reducedMotion:'no-preference',deviceScaleFactor:1});
  try{
   const page=await context.newPage();
   await page.clock.install();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   await page.mouse.move(0,0);
   const hero=page.locator('.owner-accepted-hero');
   await page.clock.runFor(24050);
   await expect(hero).toHaveAttribute('data-hero-slide','gomoku');
   const metrics=await hero.evaluate(el=>{
     const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom}};
     const board=el.querySelector('.owner-console-board');
     const panel=el.querySelector('.owner-console-panel');
     const pause=el.querySelector('.portal-rotation-toggle');
     const cell=el.querySelector('.owner-gomoku-cell');
     const corner=el.querySelector('.owner-gomoku-cell.edge-top.edge-left');
     const p=getComputedStyle(cell,'::before');
     return {board:rect(board),panel:rect(panel),console:rect(el.querySelector('.owner-console')),
       pause:rect(pause),gridBackground:p.backgroundImage,gridSize:p.backgroundSize,
       top:getComputedStyle(corner).getPropertyValue('--grid-height').trim(),
       left:getComputedStyle(corner).getPropertyValue('--grid-width').trim(),
       windowHeight:innerHeight};
   });
   expect(metrics.gridBackground).toContain('rgb(54, 59, 62)');
   expect(metrics.gridSize).toContain('2px');
   expect(metrics.top).toBe('50%');
   expect(metrics.left).toBe('50%');
   expect(Math.abs(metrics.board.width-metrics.board.height)).toBeLessThanOrEqual(2);
   await expect(hero.locator('.owner-gomoku-cell')).toHaveCount(225);
   await expect(hero.locator('.owner-gomoku-cell.star')).toHaveCount(9);
   await expect(hero.locator('.portal-rotation-toggle')).toBeVisible();
   if(width===1649){
     expect(metrics.console.bottom,JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.windowHeight-2);
     expect(metrics.board.width).toBeGreaterThanOrEqual(525);
     expect(metrics.board.width).toBeGreaterThan(metrics.panel.width);
     expect(metrics.pause.y+metrics.pause.height,JSON.stringify(metrics)).toBeLessThan(metrics.board.y);
   }
   const filename=path.resolve('test-results/home-r4/native-gomoku-'+width+'.png');
   fs.mkdirSync(path.dirname(filename),{recursive:true});
   await page.locator('.owner-console').screenshot({path:filename,animations:'disabled'});
  }finally{await context.close()}
 }
});


test('PR919 shortcuts start below the first desktop viewport without disappearing',async({browser})=>{
 for(const [width,height] of [[1649,784],[1366,900]]){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'no-preference'});
  try{
   const page=await context.newPage();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   await page.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0);});
   const dims=await page.evaluate(()=>{
    const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height};};
    return {screen:innerHeight,scrollY,hero:rect('.owner-accepted-hero'),
      console:rect('.owner-console'),shortcuts:rect('.r4-shortcuts')};
   });
   expect(dims.shortcuts.top,JSON.stringify(dims)).toBeGreaterThanOrEqual(height-1);
   expect(dims.shortcuts.height).toBeGreaterThan(40);
   expect(dims.hero.bottom,JSON.stringify(dims)).toBeLessThanOrEqual(dims.shortcuts.top);
   if(width===1649)expect(dims.console.bottom,JSON.stringify(dims)).toBeLessThanOrEqual(height-2);
   const filename=path.resolve('test-results/home-r4/pr919-first-fold-'+width+'.png');
   fs.mkdirSync(path.dirname(filename),{recursive:true});
   await page.screenshot({path:filename,animations:'disabled'});
  }finally{await context.close();}
 }
});


test('PR920 first-fold console alignment and Nasze gry in-page link',async({browser})=>{
 for(const [width,height] of [[1649,784],[1920,930]]){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'no-preference'});
  try{
   const page=await ctx.newPage();
   await page.goto(legacyHomePath(page));
   await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
   await page.evaluate(()=>document.fonts.ready);
   const rects=await page.evaluate(()=>{
    const rect=selector=>{const x=document.querySelector(selector).getBoundingClientRect();return {top:x.top,bottom:x.bottom,width:x.width,height:x.height}};
    return {board:rect('.owner-console-board'),console:rect('.owner-console'),hero:rect('.owner-accepted-hero'),panel:rect('.owner-console-panel'),shortcut:rect('.r4-shortcuts')};
   });
   expect(rects.shortcut.top).toBeGreaterThanOrEqual(height-1);
   expect(rects.console.bottom).toBeLessThanOrEqual(height);
   expect(rects.board.bottom).toBeLessThan(rects.console.bottom);
   expect(rects.console.bottom-rects.board.bottom,JSON.stringify({width,height,rects})).toBeLessThanOrEqual(width===1649?14:13);
   expect(Math.abs(rects.board.width-rects.board.height)).toBeLessThanOrEqual(2);
   if(width===1649){
    // Reference screenshot: square playing surface and the cream right panel
    // share both vertical edges; no lower-aligned empty strip above the board.
    expect(Math.abs(rects.board.top-rects.panel.top)).toBeLessThanOrEqual(2);
    expect(Math.abs(rects.board.bottom-rects.panel.bottom)).toBeLessThanOrEqual(8);
   }
   const p=path.resolve('test-results/home-r4/pr920-first-fold-'+width+'.png');
   fs.mkdirSync(path.dirname(p),{recursive:true});
   await page.screenshot({path:p,animations:'disabled'});
   const link=page.locator('.r4-hero-actions .r4-btn-gold');
   await expect(link).toHaveAttribute('href','#nasze-gry');
   await link.click();
   await expect(page).toHaveURL(/#nasze-gry$/);
   await expect(page.locator('#nasze-gry')).toBeVisible();
  }finally{await ctx.close()}
 }
});

test('PR920 Kaja portrait opens an existing Warcaby T1 bot deep link',async({browser})=>{
 const ctx=await browser.newContext({viewport:{width:1649,height:900},deviceScaleFactor:1,reducedMotion:'no-preference'});
 try{
  const page=await ctx.newPage();
  await page.clock.install();
  await page.goto(legacyHomePath(page));
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  await page.mouse.move(0,0);
  const hero=page.locator('.owner-accepted-hero');
  await page.clock.runFor(12050);
  await expect(hero).toHaveAttribute('data-hero-slide','szachy');
  const portrait=hero.locator('a.owner-bot-person');
  await expect(portrait).toHaveAttribute('aria-label','Zagraj w warcaby z botem Kaja');
  await expect(portrait).toHaveAttribute('href','https://gracz-contact-api.onrender.com/konto/warcaby/?bot=T1');
  await expect(hero.locator('.owner-ad-copy a')).toHaveAttribute('href','https://gracz-contact-api.onrender.com/konto/warcaby/?bot=T1');
 }finally{await ctx.close()}
});
// Regression: clocks stay on the board, the expanded console has none, and Remis starts a timed game.
for (const [game, route] of [
  ['szachy', '/gry/szachy/lokalnie/'],
  ['warcaby', '/gry/warcaby/boty/'],
  ['gomoku', '/gry/gomoku/boty/'],
]) {
  test('Mobile magnifier without clocks and timed Remis entry: ' + game, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'no-preference',
    });
    try {
      const page = await context.newPage();
      const gameOrigin = 'https://gracz-next-mobile-panel.onrender.com';
      await page.route(gameOrigin + '/**', request => request.fulfill({
        status: 200, contentType: 'text/html', body: '<html><body>Timed game entry</body></html>',
      }));
      await page.goto('/');
      const dismiss = page.getByRole('button', { name: 'Odrzuć wszystko' });
      if (await dismiss.isVisible()) await dismiss.click();
      const root = page.locator('#next-mobile-home');
      const card = root.locator('.card[data-game="' + game + '"]');
      const trigger = card.locator('.bot-chat-magnifier');
      await expect(trigger).toBeVisible();
      await trigger.click();
      const modal = root.locator('.chat-dialog');
      await expect(modal).toBeVisible();
      await expect(modal.locator('.clocks')).toHaveCount(0);
      const clocks = card.locator('.clocks b');
      await expect(clocks).toHaveCount(2);
      await expect(card.locator('.clocks > .active')).toHaveCount(1);
      const before = await clocks.allTextContents();
      await expect.poll(async () => (await clocks.allTextContents()).join('|'), {
        timeout: 5000,
      }).not.toBe(before.join('|'));
      await modal.locator('.chat-close').click();
      await expect(modal).toBeHidden();
      await expect(card.locator('.clocks b')).toHaveCount(2);
      await trigger.click();
      await Promise.all([
        page.waitForURL(url => url.origin === gameOrigin && url.pathname === route),
        modal.locator('.controls button').filter({ hasText: 'Remis' }).click(),
      ]);
      const url = new URL(page.url());
      expect(url.searchParams.get('quick')).toBe('1');
      expect(url.searchParams.get('bot')).toBe('N1');
      expect(url.searchParams.get('minutes')).toBe('7');
      if (game === 'szachy') expect(url.searchParams.get('mode')).toBe('bot');
    } finally {
      await context.close();
    }
  });
}


// The expanded mobile console must never relocate the board clocks.
test('Mobile chat magnifiers keep both clocks on every game board', async ({browser}) => {
  const context = await browser.newContext({viewport:{width:390,height:844}, reducedMotion:'no-preference'});
  try {
    const page = await context.newPage();
    await page.goto('/');
    const home = page.locator('#next-mobile-home');
    await expect(home.locator('.bot-chat-magnifier')).toHaveCount(3);
    const reject = page.getByRole('button', {name:'Odrzuć wszystko'}).first();
    if (await reject.isVisible()) await reject.click();
    const dialog = home.locator('.chat-dialog');
    for (const [game, label] of [['szachy','Szachy'],['warcaby','Warcaby'],['gomoku','Gomoku']]) {
      const card = home.locator('.card[data-game="'+game+'"]');
      for (const trigger of ['.bot-chat-magnifier','.panel-chat-magnifier']) {
        await expect(card.locator('.clocks b')).toHaveCount(2);
        await card.locator(trigger).click();
        await expect(dialog).toBeVisible();
        await expect(dialog.locator('h2')).toHaveText('Konsola i czat — '+label);
        await expect(dialog.locator('.clocks')).toHaveCount(0);
        await expect(dialog.locator('.chat-console-slot > .panel')).toBeVisible();
        await expect(card.locator('.clocks b')).toHaveCount(2);
        const before = await card.locator('.clocks b').allTextContents();
        await expect.poll(() => card.locator('.clocks b').allTextContents(), {timeout:6000}).not.toEqual(before);
        await dialog.locator('.chat-close').click();
        await expect(dialog).not.toBeVisible();
        await expect(card.locator('.panel')).toBeVisible();
        await expect(card.locator('.clocks b')).toHaveCount(2);
        await expect(card.locator(trigger)).toBeFocused();
      }
    }
  } finally { await context.close(); }
});

test('Green Graj opens two blue mode buttons for each mobile game', async ({browser}) => {
  const ctx=await browser.newContext({viewport:{width:320,height:700},isMobile:true,hasTouch:true});
  try {
    const page=await ctx.newPage();
    await page.route('https://gracz-next-mobile-panel.onrender.com/**',r=>r.fulfill({status:200,contentType:'text/html',body:'<html><body>Game destination</body></html>'}));
    await page.goto('/');
    const reject=page.getByRole('button',{name:'Odrzuć wszystko'}).first();
    if(await reject.isVisible())await reject.click();
    const root=page.locator('#next-mobile-home'), dialog=root.locator('#quick-sheet');
    for(const [game,name] of [['szachy','Szachy'],['warcaby','Warcaby'],['gomoku','Gomoku']]){
      await root.locator('.card[data-game="'+game+'"] .play').tap();
      await expect(dialog).toHaveAttribute('data-play-mode','');
      await expect(dialog.locator('h2')).toHaveText(name+' — wybierz tryb gry');
      const bot=dialog.getByRole('button',{name:'Zagraj z botem',exact:true});
      const player=dialog.getByRole('button',{name:'Zagraj z innym graczem',exact:true});
      await expect(bot).toBeEnabled();await expect(player).toBeEnabled();
      await expect(bot).toHaveCSS('background-color','rgb(169, 221, 255)');
      await expect(player).toHaveCSS('background-color','rgb(169, 221, 255)');
      expect((await bot.boundingBox()).height).toBeGreaterThanOrEqual(48);
      const botBox=await bot.boundingBox(),playerBox=await player.boundingBox();
      expect(Math.abs(playerBox.y-botBox.y)).toBeLessThanOrEqual(1);
      expect(playerBox.x).toBeGreaterThanOrEqual(botBox.x+botBox.width);
      expect(playerBox.x+playerBox.width).toBeLessThanOrEqual(321);
      await bot.tap();
      await expect(dialog.locator('h2')).toHaveText(name+' — wybierz bota');
      await expect(dialog.locator('.quick-choice').first()).toBeVisible();
      await dialog.locator('#quick-close').tap();
    }
    await root.locator('.card[data-game="gomoku"] .play').tap();
    await Promise.all([page.waitForURL(u=>u.origin==='https://graj.gracz.pl'&&u.pathname==='/panel-gracza/'&&u.searchParams.get('game')==='gomoku'&&u.hash==='#stoly'),dialog.getByRole('button',{name:'Zagraj z innym graczem',exact:true}).tap()]);
  }finally{await ctx.close();}
});
test('Mobile game mode buttons intensify blue under touch and clear on cancel',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try{
    const page=await ctx.newPage();await page.goto('/');
    const reject=page.getByRole('button',{name:'Odrzuć wszystko'}).first();
    if(await reject.isVisible())await reject.click();
    const root=page.locator('#next-mobile-home'), dialog=root.locator('#quick-sheet');
    await root.locator('.card[data-game="szachy"] .play').tap();
    const bot=dialog.locator('#quick-play-bot'),player=dialog.locator('#quick-play-player');
    const a=await bot.boundingBox(),b=await player.boundingBox();
    await bot.evaluate((el,{a,b})=>{
      const root=el.getRootNode(), other=root.getElementById('quick-play-player');
      const touch=(target,rect)=>new Touch({identifier:1,target,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2});
      el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,cancelable:true,touches:[touch(el,a)]}));
    },{a,b});
    await expect(bot).toHaveAttribute('data-mode-touch','');
    await expect(bot).toHaveCSS('background-color','rgb(100, 185, 241)');
    await bot.evaluate((el,b)=>{el.dispatchEvent(new TouchEvent('touchmove',{bubbles:true,cancelable:true,touches:[new Touch({identifier:1,target:el,clientX:b.x+b.width/2,clientY:b.y+b.height/2})]}));},b);
    await expect(player).toHaveAttribute('data-mode-touch','');
    await expect(player).toHaveCSS('background-color','rgb(100, 185, 241)');
    await bot.evaluate(el=>el.dispatchEvent(new TouchEvent('touchcancel',{bubbles:true})));
    await expect(player).not.toHaveAttribute('data-mode-touch','');
    await expect(dialog).toBeVisible();
  }finally{await ctx.close();}
});

test('Four mobile homepage actions follow approved order and colors without overflow',async({browser})=>{
  for(const width of [320,360,390,430,680]){
    const ctx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true});
    try{
      const page=await ctx.newPage();await page.goto('/');
      const reject=page.getByRole('button',{name:'Odrzuć wszystko'}).first();
      if(await reject.isVisible())await reject.click();
      const links=page.locator('#next-mobile-home .intro-row a');
      expect((await links.allTextContents()).map(s=>s.trim())).toEqual(['Turnieje','Stoły','Utwórz stół','Szybki start']);
      const colors=['rgb(255, 255, 255)','rgb(209, 216, 223)','rgb(232, 188, 89)','rgb(169, 221, 255)'];
      let previous=null;
      for(let i=0;i<4;i++){
        const link=links.nth(i);await expect(link).toHaveCSS('background-color',colors[i]);
        const rect=await link.boundingBox();
        const play=await page.locator('#next-mobile-home .card .play').first().boundingBox();
        expect(Math.abs(rect.height-play.height)).toBeLessThanOrEqual(1);
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.x+rect.width).toBeLessThanOrEqual(width+1);
        expect(await link.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
        if(previous){expect(Math.abs(rect.y-previous.y)).toBeLessThanOrEqual(1);expect(rect.x).toBeGreaterThanOrEqual(previous.x+previous.width-1);}
        previous=rect;
      }
      await expect(links.first()).toHaveAttribute('href','https://gracz-next-mobile-panel.onrender.com/panel-gracza/#turnieje');
      await expect(links.nth(1)).toHaveAttribute('href','https://graj.gracz.pl/panel-gracza/#stoly');
      await expect(links.last()).toHaveAttribute('href','https://graj.gracz.pl/panel-gracza/#stoly');
      // Szybki start opens the tables screen on the game server.
      await page.route('https://graj.gracz.pl/panel-gracza/', route => route.fulfill({ contentType: 'text/html', body: '<title>Stoły</title>' }));
      await links.last().tap();
      await expect(page).toHaveURL('https://graj.gracz.pl/panel-gracza/#stoly');
      // The former guest page stays available at its own address.
      await page.goto('/szybki-start/');
      await expect(page.locator('#start .games a[data-bot]')).toHaveCount(3);
      await expect(page.locator('#start .games a').first()).toBeVisible();
    }finally{await ctx.close();}
  }
});

test('Mobile homepage headline has the approved stronger weight',async({browser})=>{
  const ctx=await browser.newContext({viewport:{width:320,height:700},isMobile:true,hasTouch:true});
  try{const page=await ctx.newPage();await page.goto('/');const heading=page.locator('#next-mobile-home .mobile-home-heading');await expect(heading).toHaveText('Zostań najlepszym graczem');await expect(heading).toHaveCSS('font-weight','800');await expect(heading).toHaveCSS('-webkit-text-stroke-width','0px');expect(await heading.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);}finally{await ctx.close();}
});

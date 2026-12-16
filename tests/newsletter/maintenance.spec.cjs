const {test, expect} = require('@playwright/test');
const {readFileSync, readdirSync} = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../maintenance-site');
const pages = readdirSync(root, {recursive:true}).filter(p => p.endsWith('.html') && readFileSync(path.join(root,p),'utf8').includes('legal-links.js'));

test.beforeEach(async ({page}) => {
  await page.route('**/*', route => new URL(route.request().url()).origin === 'http://127.0.0.1:4174' ? route.continue() : route.abort());
});

test('gracz.pl/paneladmina opens canonical OWNER login and strips tracking query', async ({page}) => {
  const target='https://gracz-contact-api.onrender.com/owner/newsletter/login';
  await page.route(target,route=>route.fulfill({
    status:200,contentType:'text/html',
    body:'<!doctype html><html lang="pl"><title>Panel administratora</title><body>Logowanie właściciela</body></html>'
  }));
  await page.goto('/paneladmina/?utm_source=chatgpt.com',{waitUntil:'domcontentloaded'});
  await expect(page).toHaveURL(target);
  // The destination is another origin and is mocked in CI. Check the
  // canonical URL, not the body of a synthetic cross-origin navigation.
  expect(new URL(page.url()).search).toBe('');
  const source=readFileSync(path.join(root,'paneladmina/index.html'),'utf8');
  expect(source).toContain('rel="noreferrer noopener"');
});

test('maintenance persists after input, navigation and restored pages', async ({page}) => {
  const posts=[];
  page.on('request', r => {if(r.method()==='POST')posts.push(r.url());});
  await page.goto('/newsletter/');
  await expect(page.locator('#nl-form input[name="email"]')).toBeDisabled();
  await page.evaluate(() => {
    document.querySelector('#nl-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  });
  await expect(page.locator('#nl-status')).toContainText('chwilowo niedostępny');
  await page.evaluate(() => {location.hash='unsubscribe=synthetic-bearer';});
  await expect(page.locator('#nl-action-button')).toBeEnabled();
  await expect(page.locator('#nl-action-status')).toContainText('Operacje newslettera są chwilowo niedostępne');
  await expect.poll(() => page.url()).not.toContain('synthetic-bearer');
  await page.evaluate(() => {location.hash='nl-maintenance-notice';});
  await expect(page.locator('#nl-status')).toContainText('chwilowo niedostępny');
  expect(posts).toEqual([]);
});

test('maintenance does not block an existing unsubscribe token', async ({page}) => {
  const calls=[];
  await page.route('https://gracz-contact-api.onrender.com/newsletter/unsubscribe', async route => {
    calls.push(route.request().postDataJSON());
    await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({ok:true,state:'unsubscribed'})});
  });
  await page.goto('/newsletter/#unsubscribe=synthetic-bearer');
  await expect(page.locator('#nl-action-button')).toBeEnabled();
  await page.locator('#nl-action-button').click();
  await expect(page.locator('#nl-action-title')).toHaveText('Subskrypcja wyłączona');
  expect(calls).toEqual([{token:'synthetic-bearer'}]);
});

async function openPortalContact(page){
  // The approved homepage links to /kontakt/. Exercise the existing
  // conditional opt-in modal where the desktop portal still provides it.
  await expect(page.locator('.site-footer a[href="/kontakt/"]')).toHaveCount(1);
  await page.goto('/gry/');
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  await page.evaluate(() => document.querySelector('[data-modal="contact"]').click());
}

test('paused contact form does not offer newsletter opt-in', async ({page}) => {
  await page.goto('/index.html');
  await openPortalContact(page);
  await expect(page.locator('.contact-form__newsletter')).toBeHidden();
  await expect(page.locator('[data-contact-form] [name="newsletter"]')).toBeDisabled();
});

test('confirmed backend readiness enables newsletter signup, but not by stale /health', async ({page}) => {
  await page.route('https://gracz-contact-api.onrender.com/newsletter/ready', route =>
    route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ready:true,configured:true,intakePaused:false,schemaReady:true})}));
  await page.goto('/newsletter/');
  await expect(page.locator('#nl-submit')).toBeEnabled();
  await expect(page.locator('#nl-consent')).toBeEnabled();
  await expect(page.locator('#nl-request-button')).toBeEnabled();
  await expect(page.locator('#nl-maintenance-notice')).toBeHidden();
  await page.goto('/index.html');
  const form=page.locator('form[data-newsletter]').first();
  await expect(form.locator('button[type="submit"]')).toBeEnabled();
  await expect(form.locator('input[type="email"]')).toBeEnabled();
  await openPortalContact(page);
  await expect(page.locator('.contact-form__newsletter')).toBeVisible();
  await expect(page.locator('[data-contact-form] [name="newsletter"]')).toBeEnabled();
});

test('new-only DOI readiness enables subscribe and verified status without reviving legacy tokens', async ({page}) => {
  await page.route('https://gracz-contact-api.onrender.com/newsletter/ready', route =>
    route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ready:true,configured:true,intakePaused:false,schemaReady:true,newOnly:true})}));
  await page.goto('/newsletter/');
  await expect(page.locator('#nl-submit')).toBeEnabled();
  await expect(page.locator('#nl-consent')).toBeEnabled();
  await expect(page.locator('#nl-request-button')).toBeEnabled();
  await expect(page.locator('#nl-status-panel')).toBeVisible();
  await page.goto('/newsletter/#confirm=n1.compromised');
  await expect(page.locator('#nl-action-button')).toBeDisabled();
});

test('new-only readiness permits footer DOI but never contact-form legacy opt-in', async ({page}) => {
  await page.route('https://gracz-contact-api.onrender.com/newsletter/ready', route =>
    route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ready:true,configured:true,intakePaused:false,schemaReady:true,newOnly:true})}));
  await page.goto('/index.html');
  const footer=page.locator('form[data-newsletter]').first();
  await expect(footer.locator('button[type="submit"]')).toBeEnabled();
  await expect(footer.locator('input[name="consent"]')).toBeEnabled();
  await openPortalContact(page);
  await expect(page.locator('.contact-form__newsletter')).toBeHidden();
  await expect(page.locator('[data-contact-form] [name="newsletter"]')).toBeDisabled();
});

test('HTTP 200 without schema confirmation still blocks newsletter signup', async ({page}) => {
  await page.route('https://gracz-contact-api.onrender.com/newsletter/ready', route =>
    route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ready:true,configured:true,intakePaused:false,schemaReady:false})}));
  await page.goto('/newsletter/');
  await expect(page.locator('#nl-submit')).toBeDisabled();
  await expect(page.locator('#nl-maintenance-notice')).toBeVisible();
});


test('account links navigate directly; Newsletter opens in-place with safe disabled defaults',async({page})=>{
  await page.goto('/index.html');
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  const login=page.locator('.site-header a.btn--outline.btn--head');
  const register=page.locator('.site-header a.btn--gold.btn--head');
  await expect(login).toHaveAttribute('href','https://gracz-contact-api.onrender.com/konto/?widok=login');
  await expect(register).toHaveAttribute('href','https://gracz-contact-api.onrender.com/konto/');
  const newsletter=page.locator('.site-header [data-newsletter-open]');
  if(!(await newsletter.isVisible()))await page.locator('.site-header .burger').click();
  await newsletter.click();
  const popup=page.locator('#newsletter-signup-modal');
  await expect(popup).toBeVisible();
  await expect(popup.locator('input[name="email"]')).toBeDisabled();
  await expect(popup.locator('input[name="consent"]')).toBeDisabled();
  expect(new URL(page.url()).pathname).toBe('/index.html');
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
});

test('header Newsletter signup uses actual flow with consent and DOI, no navigation',async({page})=>{
  await page.route('https://gracz-contact-api.onrender.com/newsletter/ready',route=>
    route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ready:true,configured:true,intakePaused:false,schemaReady:true,newOnly:true})}));
  const posts=[];
  await page.route('https://gracz-contact-api.onrender.com/newsletter/subscribe',route=>{
    posts.push(route.request().postDataJSON());
    return route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ok:true,state:'request_received'})});
  });
  await page.goto('/index.html');
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  const entry=page.locator('.site-header [data-newsletter-open]');
  if(!(await entry.isVisible()))await page.locator('.site-header .burger').click();
  await entry.click();
  const popup=page.locator('#newsletter-signup-modal');
  await expect(popup).toBeVisible();
  await expect(popup.locator('input[name="email"]')).toBeEnabled();
  await popup.locator('input[name="email"]').fill('signup-from-register@example.pl');
  await popup.locator('button[type="submit"]').click();
  await expect(popup.locator('[data-footer-newsletter-error="consent"]')).toContainText('Zaznacz zgodę');
  expect(posts).toHaveLength(0);
  await popup.locator('input[name="consent"]').check();
  await popup.locator('button[type="submit"]').click();
  await expect(page.locator('#newsletter-success-modal')).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({email:'signup-from-register@example.pl',consent:true});
  expect(new URL(page.url()).pathname).toBe('/index.html');
});

test('top Newsletter button opens accessible signup and stays safely disabled until API ready', async ({page}) => {
  await page.goto('/index.html');
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  const nav=page.locator('.site-header [data-newsletter-open]');
  await expect(nav).toHaveText('Newsletter');
  if(!(await nav.isVisible()))await page.locator('.site-header .burger').click();
  await nav.click();
  const dialog=page.locator('#newsletter-signup-modal');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input[name="email"]')).toBeDisabled();
  await expect(dialog.locator('input[name="consent"]')).toBeDisabled();
  await expect(dialog.locator('#newsletter-signup-title')).toHaveText('Nasz Newsletter');
  await expect(dialog.locator('#newsletter-signup-intro')).toHaveText('Bądź zawsze na bieżąco z gracz.pl');
  await expect(dialog.locator('.newsletter-r3-logo b')).toHaveText('.pl');
  await expect(dialog.locator('.newsletter-r3-benefits li')).toHaveCount(4);
  const premiumButton=dialog.locator('button[type="submit"]');
  await expect(premiumButton).toBeDisabled();
  await expect(premiumButton).toHaveCSS('border-top-left-radius','14px');
  await expect(premiumButton).toHaveCSS('background-image',/linear-gradient/);
  const premiumEmail=dialog.locator('.newsletter-signup__email-field');
  await expect(premiumEmail).toBeVisible();
  await expect(premiumEmail.locator('.newsletter-signup__email-icon')).toHaveText('✉');
  await expect(premiumEmail).toHaveCSS('background-image',/linear-gradient/);
  await expect(premiumEmail.locator('input[name="email"]')).toHaveAttribute('autocomplete','email');
  await expect(dialog.locator('[data-footer-newsletter-status]')).toContainText('tymczasowo niedostępne');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  if(await nav.isVisible())await expect(nav).toBeFocused();
  else await expect(page.locator('.site-header .burger')).toBeFocused();
});

test('top Newsletter uses existing verified subscribe and Premium result flow', async ({page}) => {
  await page.route('https://gracz-contact-api.onrender.com/newsletter/ready',route=>
    route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ready:true,configured:true,intakePaused:false,schemaReady:true,newOnly:true})}));
  const posts=[];
  await page.route('https://gracz-contact-api.onrender.com/newsletter/subscribe',route=>{
    posts.push(route.request().postDataJSON());
    return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ok:true,state:'request_received'})});
  });
  await page.goto('/index.html');
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  const nav=page.locator('.site-header [data-newsletter-open]');
  if(!(await nav.isVisible()))await page.locator('.site-header .burger').click();
  await nav.click();
  const dialog=page.locator('#newsletter-signup-modal');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input[name="email"]')).toBeEnabled();
  const premiumEmail=dialog.locator('.newsletter-signup__email-field');
  await dialog.locator('input[name="email"]').focus();
  await expect(premiumEmail).toHaveCSS('box-shadow',/rgb/);
  await dialog.locator('input[name="email"]').fill('newsletter-e2e@example.pl');
  await dialog.locator('input[name="consent"]').check();
  await dialog.locator('button[type="submit"]').click();
  await expect(page.locator('#newsletter-success-modal')).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({email:'newsletter-e2e@example.pl',consent:true});
});


test('verified status read recovers from transient server error without losing mailbox proof',async({page})=>{
  await page.route('https://gracz-contact-api.onrender.com/newsletter/ready',route=>
    route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ready:true,configured:true,intakePaused:false,schemaReady:true,newOnly:true})}));
  let attempts=0;
  await page.route('https://gracz-contact-api.onrender.com/newsletter/status-check',route=>{
    attempts++;
    return route.fulfill({status:attempts===1?503:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:attempts===1?'{"error":{"code":"TEMPORARY"}}':'{"ok":true,"state":"pending"}'});
  });
  await page.goto('/newsletter/#status=ns2.synthetic-local-proof');
  const action=page.locator('#nl-action-button');
  await expect(page.locator('#nl-action-title')).toHaveText('Nie udało się odczytać statusu');
  await expect(action).toBeEnabled();
  await expect(action).toHaveText('Ponów sprawdzenie statusu');
  await expect(action).toBeEnabled();
  await action.click();
  await expect(page.locator('#nl-action-title')).toHaveText('Oczekuje na potwierdzenie');
  expect(attempts).toBe(2);
  expect(page.url()).not.toContain('synthetic-local-proof');
});

test('expired status proof explains how to request a fresh link without changing subscription',async({page})=>{
  await page.route('https://gracz-contact-api.onrender.com/newsletter/ready',route=>
    route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ready:true,configured:true,intakePaused:false,schemaReady:true,newOnly:true})}));
  await page.route('https://gracz-contact-api.onrender.com/newsletter/status-check',route=>
    route.fulfill({status:400,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},body:'{"error":{"code":"NEWSLETTER_STATUS_REJECTED"}}'}));
  await page.goto('/newsletter/#status=ns2.synthetic-invalid-proof');
  const action=page.locator('#nl-action-button');
  await expect(page.locator('#nl-action-title')).toHaveText('Link do sprawdzenia statusu jest nieaktualny');
  await expect(page.locator('#nl-action-copy')).toContainText('poproś o nowy link');
  await expect(action).toBeHidden();
});

test('every shared script reference invalidates the pre-maintenance cache', async () => {
  for(const file of pages){
    const source=readFileSync(path.join(root,file),'utf8');
    if(file.replaceAll('\\\\','/')==='index.html'){
      expect(source,file).toContain('src="/assets/legal-links.js?v=mobile-r10c-search-r4-newsletter-light-r1"');
    }else{
    expect(source,file).toMatch(/\/assets\/legal-links\.js\?v=r(?:40-new-only-r1|41-active-modal-r1|42-verified-status-r1|43-verified-copy-r1|44-live-duplicate-r1|48-header-newsletter-dialog-20261021|49-premium-email-input-20261022)/);
    }
  }
});

for(const width of [390,768,1440]) test(`all footer surfaces fit maintenance text at ${width}px`,async({page})=>{
  test.setTimeout(120000);
  await page.setViewportSize({width,height:1000});
  const posts=[];
  page.on('request', r => {if(r.method()==='POST')posts.push(r.url());});
  for(const file of pages){
    await page.goto('/'+file);
    const reject=page.getByRole('button',{name:'Odrzuć wszystko'});
    if(await reject.isVisible())await reject.click();
    for(const form of await page.locator('form[data-newsletter]').all()){
      await expect(form.locator('button[type="submit"]'),file).toBeDisabled();
      if(width<=680 && await page.locator('[data-global-footer]').count()){
        await expect(form,file).toBeHidden();
        await form.evaluate(f=>f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
        const mobile=page.locator('[data-global-footer] footer.mobile-home-footer');
        await expect(mobile,file).toBeVisible();
        const newsletter=mobile.getByRole('link',{name:'Newsletter',exact:true});
        await expect(newsletter,file).toHaveAttribute('href','/newsletter/');
        await newsletter.focus();
        await expect(newsletter,file).toBeFocused();
        const box=await newsletter.boundingBox();
        expect(box.x,file).toBeGreaterThanOrEqual(0);
        expect(box.x+box.width,file).toBeLessThanOrEqual(width);
        await expect(mobile.locator('form'),file).toHaveCount(0);
        continue;
      }
      const link=form.locator('[data-footer-newsletter-status] a');
      await expect(link,file).toBeVisible();
      await form.evaluate(f=>f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
      await expect(link,file).toBeVisible();
      await link.focus();
      await expect(link).toBeFocused();
      const geometry=await form.evaluate(f=>{
        const status=f.querySelector('[data-footer-newsletter-status]').getBoundingClientRect();
        const footer=f.closest('footer');
        const legal=footer?.querySelector('.footer-bottom, .footer-legal');
        return {right:status.right,left:status.left,bottom:status.bottom,legalTop:legal?.getBoundingClientRect().top};
      });
      expect(geometry.left,file).toBeGreaterThanOrEqual(0);
      expect(geometry.right,file).toBeLessThanOrEqual(width);
      if(geometry.legalTop)expect(geometry.bottom,file).toBeLessThanOrEqual(geometry.legalTop);
    }
  }
  expect(posts).toEqual([]);
});

for(const mode of ['confirm','unsubscribe','status']) for(const prefix of ['n1','ns1']) {
  test(`compromised ${prefix} ${mode} never posts, including restored navigation`,async({page})=>{
    const posts=[];
    page.on('request',r=>{if(r.method()==='POST')posts.push(r.url());});
    await page.goto('/newsletter/#'+mode+'='+prefix+'.synthetic-forged');
    await expect(page.locator('#nl-action-button')).toBeDisabled();
    await expect(page.locator('#nl-action-status')).toContainText('Ten link został unieważniony');
    await expect(page.locator('#nl-action-button')).toBeHidden();
    await expect(page.locator('#nl-action-status')).toBeFocused();
    await expect(page.locator('#nl-action-status')).toContainText('Nie potwierdzono zmiany subskrypcji');
    expect(page.url()).not.toContain('synthetic-forged');
    await page.evaluate(()=>{
      document.querySelector('#nl-action-button').dispatchEvent(new MouseEvent('click'));
      window.dispatchEvent(new PageTransitionEvent('pagehide'));
      window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    });
    await page.evaluate(({mode,prefix})=>{location.hash=mode+'='+prefix+'.synthetic-replay';},{mode,prefix});
    await expect(page.locator('#nl-action-button')).toBeDisabled();
    await page.evaluate(()=>document.querySelector('#nl-action-button').dispatchEvent(new MouseEvent('click')));
    expect(posts).toEqual([]);
  });
}


for(const prefix of ['n1','ns1']) for(const mode of ['confirm','unsubscribe','status']) {
  test('revoked '+prefix+' '+mode+' link with leading whitespace never allows action',async({page})=>{
    const outgoing=[];
    page.on('request',request=>{if(request.method()==='POST')outgoing.push(request.url());});
    await page.goto('/newsletter/#'+mode+'=%20'+prefix+'.synthetic-retired');
    await expect(page.locator('#nl-action-title')).toHaveText('Link został unieważniony');
    await expect(page.locator('#nl-action-button')).toBeHidden();
    await expect(page.locator('#nl-action-status')).toContainText('Nie potwierdzono zmiany subskrypcji');
    await expect.poll(()=>page.url()).not.toContain('synthetic-retired');
    expect(outgoing).toHaveLength(0);
  });
}


test('direct mobile newsletter link opens its dedicated page, with no hidden readiness probe', async ({page},testInfo) => {
  test.skip(testInfo.project.name !== 'mobile','Direct mobile entry contract');
  await page.setViewportSize({width:390,height:844});
  let readiness=0;
  const posts=[];
  page.on('request',request=>{if(request.method()==='POST')posts.push(request.url());});
  await page.route('https://gracz-contact-api.onrender.com/newsletter/ready',route=>{
    readiness++;
    return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({ready:true,configured:true,intakePaused:false,schemaReady:true,newOnly:true})});
  });
  await page.goto('/');
  const mobile=page.locator('#next-mobile-home');
  await expect(mobile.locator('header.site')).toBeVisible();
  await expect(page.locator('.site-footer form[data-newsletter] button[type="submit"]')).toBeDisabled();
  expect(readiness).toBe(0);
  await page.getByRole('button',{name:'Odrzuć wszystko'}).click();
  await mobile.locator('#home-menu summary').click();
  await mobile.getByRole('navigation',{name:'Menu dodatkowe'}).getByRole('link',{name:'Newsletter',exact:true}).click();
  await expect(page).toHaveURL(/\/newsletter\/$/);
  // Navigation can expose the initial HTML before deferred scripts execute.
  // Require the mock readiness request and the post-readiness UI, not that transient state.
  await expect.poll(()=>readiness).toBeGreaterThan(0);
  await expect(page.locator('#nl-maintenance-notice')).toBeHidden();
  await expect(page.locator('#nl-title')).toHaveText('Nasz Newsletter');
  await expect(page.locator('#newsletter-page-intro')).toHaveText('Bądź zawsze na bieżąco z gracz.pl');
  await expect(page.locator('#nl-submit')).toBeEnabled();
  await expect(page.locator('#nl-consent')).toBeEnabled();
  expect(posts).toEqual([]);
});

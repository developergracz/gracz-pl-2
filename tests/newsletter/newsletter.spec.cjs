const { test, expect } = require('@playwright/test');
const API='https://gracz-contact-api.onrender.com';
// Every external request is intercepted. These tests can never send real mail.
async function mock(page, handler = () => ({ok:true,state:'request_received'})) {
  const requests=[];
  await page.route('**/*', async route => {
    const request=route.request(), url=new URL(request.url());
    if(url.origin==='http://127.0.0.1:4174'){
      // Exercise the future Owner-approved enabled state in test isolation
      // only. Production assets remain explicitly fail-closed.
      if(url.pathname==='/assets/newsletter-full-max-r1.js'||url.pathname==='/assets/legal-links.js'){
        const response=await route.fetch();
        const source=await response.text();
        const anchor='var NEWSLETTER_PUBLIC_INTAKE_ENABLED=false;';
        if(!source.includes(anchor))throw new Error('Expected explicit newsletter maintenance gate in browser fixture');
        return route.fulfill({response,body:source.replace(anchor,'var NEWSLETTER_PUBLIC_INTAKE_ENABLED=true;')});
      }
      return route.continue();
    }
    if(url.origin!==API)return route.abort();
    // New opt-out readiness is a safe GET, not a business mutation. During
    // old newsletter tests the new opt-out-only runtime is deliberately OFF.
    if(request.method()==='GET'&&url.pathname==='/newsletter/withdrawal-ready'){
      return route.fulfill({status:503,contentType:'application/json',
        headers:{'access-control-allow-origin':'*'},
        body:JSON.stringify({ready:false,configured:false,withdrawalOnly:true,newsletterIntakeEnabled:false})});
    }
    if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-methods':'POST','access-control-allow-headers':'content-type'}});
    const payload=request.postDataJSON();requests.push({path:url.pathname,payload});
    const response=await handler(url.pathname,payload);
    if(response.network)return route.abort('failed');
    return route.fulfill({status:response.http||200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(response)}).catch(()=>{});
  });
  return requests;
}
// Owner-approved layout: withdrawal and status self-service live in disclosures
// below the hero, so only the subscribe e-mail field is visible by default.
async function openPanel(page,id){
  const panel=page.locator('#'+id);
  if(!(await panel.evaluate(node=>node.open)))await panel.locator('summary').click();
  await expect(panel).toHaveAttribute('open','');
}
test('approved layout shows one e-mail field, no duplicate signup and opens linked panels',async({page})=>{
  const posts=[];
  page.on('request',r=>{if(r.method()==='POST')posts.push(r.url());});
  await page.goto('/newsletter/');
  await expect(page.locator('input[type="email"]:visible')).toHaveCount(1);
  await expect(page.locator('#nl-email')).toBeVisible();
  await expect(page.locator('#nl-form input[name="name"]')).toHaveAttribute('type','hidden');
  const nav=page.locator('.site-header .nl-nav-current');
  await expect(nav).toHaveAttribute('aria-current','page');
  await expect(nav).toHaveAttribute('href','/newsletter/');
  await expect(page.locator('.site-header [data-newsletter-open]')).toHaveCount(0);
  await expect(page.locator('#newsletter-signup-modal')).toHaveCount(0);
  await expect(page.locator('form[data-newsletter]')).toHaveCount(0);
  await expect(page.locator('#nl-maintenance-notice')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.evaluate(()=>{location.hash='nl-status-panel';});
  await expect(page.locator('#nl-status-panel')).toHaveAttribute('open','');
  await expect(page.locator('#nl-check-email')).toBeVisible();
  await page.goto('/newsletter/#nl-withdrawal-panel');
  await expect(page.locator('#nl-withdrawal-panel')).toHaveAttribute('open','');
  expect(posts).toEqual([]);
});
test('#283 withdrawal-only flow: readiness, neutral request and manual fragment proof confirm',{timeout:45000},async({page})=>{
  const requests=[];
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin==='http://127.0.0.1:4174')return route.continue();
    if(url.origin!==API)return route.abort();
    if(request.method()==='OPTIONS')return route.fulfill({status:204,
      headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type'}});
    const ready=request.method()==='GET'&&url.pathname==='/newsletter/withdrawal-ready';
    if(ready)return route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ready:true,configured:true,withdrawalOnly:true,newsletterIntakeEnabled:false})});
    if(request.method()!=='POST')return route.abort();
    requests.push({path:url.pathname,payload:request.postDataJSON()});
    return route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify(url.pathname.endsWith('withdrawal-confirm')?
        {ok:true,state:'provider_off_verified',confirmed:false}:
        {ok:true,state:'request_received'})});
  });
  await page.goto('/newsletter/');
  expect(await page.locator('#nl-subscribe-panel').evaluate(
    node=>Boolean(node.compareDocumentPosition(document.querySelector('#nl-withdrawal-panel'))&Node.DOCUMENT_POSITION_FOLLOWING)
  )).toBe(true);
  await expect(page.locator('#nl-withdrawal-submit')).toBeEnabled();
  await expect(page.locator('#nl-submit')).toBeDisabled();
  await openPanel(page,'nl-withdrawal-panel');
  await page.locator('#nl-withdrawal-email').fill('synthetic@example.test');
  await page.locator('#nl-withdrawal-submit').click();
  await expect(page.locator('#nl-withdrawal-status')).toContainText(/sprawdź skrzynkę/i);
  expect(requests).toHaveLength(1);
  expect(requests[0].path).toBe('/newsletter/withdrawal-request');
  const id='912cabea-71cc-4c26-9201-3bd421333333',token='a'.repeat(43);
  await page.goto('/newsletter/#withdrawal='+id+'.'+token);
  await expect(page.locator('#nl-withdrawal-action')).toBeVisible();
  await expect(page.locator('#nl-withdrawal-action')).toHaveAttribute('open','');
  expect(await page.locator('#nl-withdrawal-action').evaluate(node=>node.parentElement===document.body)).toBe(true);
  const rect=await page.locator('#nl-withdrawal-action').boundingBox();
  const viewport=page.viewportSize();
  expect(rect).not.toBeNull();
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.y+rect.height).toBeLessThanOrEqual(viewport.height+1);
  await expect(page.locator('#nl-withdrawal-confirm')).toBeVisible();
  await expect(page.locator('#nl-withdrawal-confirm')).toBeEnabled();
  expect(page.url()).not.toContain(token);
  expect(requests).toHaveLength(1); // opening a link never performs opt-out
  await page.locator('#nl-withdrawal-confirm').click();
  await expect(page.locator('#nl-withdrawal-confirm-title')).toHaveText('Zostałeś wypisany z newslettera gracz.pl');
  await expect(page.locator('#nl-withdrawal-action-status')).toContainText('bez nowej, potwierdzonej zgody');
  await expect(page.locator('#nl-withdrawal-action')).toHaveClass(/nl-withdrawal-dialog--success/);
  await expect(page.locator('#nl-withdrawal-confirm')).toBeHidden();
  await expect(page.locator('#nl-withdrawal-cancel')).toHaveText('Zamknij');
  expect(requests).toEqual([
    {path:'/newsletter/withdrawal-request',payload:{email:'synthetic@example.test',website:''}},
    {path:'/newsletter/withdrawal-confirm',payload:{challengeId:id,token}}
  ]);
});

test('withdrawal link shows a premium modal; cancel never changes consent',async({page})=>{
  const requests=[];
  await page.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.origin==='http://127.0.0.1:4174')return route.continue();
    if(url.origin!==API)return route.abort();
    if(request.method()==='OPTIONS')return route.fulfill({status:204,headers:{
      'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS',
      'access-control-allow-headers':'content-type'}});
    if(request.method()==='GET'&&url.pathname==='/newsletter/withdrawal-ready')
      return route.fulfill({status:200,contentType:'application/json',
        headers:{'access-control-allow-origin':'*'},
        body:JSON.stringify({ready:true,withdrawalOnly:true,newsletterIntakeEnabled:false})});
    if(request.method()==='GET'&&url.pathname==='/newsletter/ready')
      return route.fulfill({status:503,contentType:'application/json',
        headers:{'access-control-allow-origin':'*'},body:JSON.stringify({ready:false})});
    // Only mutation requests are counted; readiness checks may occur automatically.
    requests.push(url.pathname);
    return route.abort();
  });
  const id='912cabea-71cc-4c26-9201-3bd421333333',token='c'.repeat(43);
  await page.goto('/newsletter/#withdrawal='+id+'.'+token);
  const dialog=page.locator('#nl-withdrawal-action');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#nl-withdrawal-confirm')).toBeEnabled();
  await expect(dialog.locator('#nl-withdrawal-confirm-title')).toHaveText('Potwierdź wypisanie z newslettera');
  expect(page.url()).not.toContain(token);
  expect(requests).toEqual([]);
  await dialog.locator('#nl-withdrawal-cancel').click();
  await expect(dialog).toBeHidden();
  expect(requests).toEqual([]);
  await page.reload();
  await expect(dialog).toBeHidden();
  await page.goto('/newsletter/#withdrawal=invalid');
  await expect(dialog).toBeHidden();
  expect(requests).toEqual([]);
});

test('withdrawal unresolved delivery response never claims successful unsubscribe',async({page})=>{
  const changes=[];
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin==='http://127.0.0.1:4174')return route.continue();
    if(url.origin!==API)return route.abort();
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{
      'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS',
      'access-control-allow-headers':'content-type'}});
    if(req.method()==='GET'&&url.pathname==='/newsletter/withdrawal-ready')
      return route.fulfill({status:200,contentType:'application/json',
        headers:{'access-control-allow-origin':'*'},
        body:JSON.stringify({ready:true,withdrawalOnly:true,newsletterIntakeEnabled:false})});
    if(req.method()==='POST'&&url.pathname==='/newsletter/withdrawal-confirm'){
      changes.push(req.postDataJSON());
      return route.fulfill({status:200,contentType:'application/json',
        headers:{'access-control-allow-origin':'*'},
        body:JSON.stringify({ok:true,state:'request_received',confirmed:false})});
    }
    return route.abort();
  });
  const token='d'.repeat(43),id='912cabea-71cc-4c26-9201-3bd421444444';
  await page.goto('/newsletter/#withdrawal='+id+'.'+token);
  const dialog=page.locator('#nl-withdrawal-action');
  await expect(dialog).toBeVisible();
  await dialog.locator('#nl-withdrawal-confirm').click();
  await expect(dialog.locator('#nl-withdrawal-confirm-title')).toHaveText('Wypisanie wymaga weryfikacji');
  await expect(dialog.locator('#nl-withdrawal-action-status')).toContainText('Nie ponawiaj operacji');
  await expect(dialog).not.toHaveClass(/nl-withdrawal-dialog--success/);
  expect(changes).toEqual([{challengeId:id,token}]);
});

test('inline validation, keyboard focus, clearing and voluntary status request', async ({page},info) => {
  const requests=await mock(page);
  await page.goto('/newsletter/');
  await page.locator('#nl-submit').click();
  await expect(page.locator('#nl-email')).toBeFocused();
  await expect(page.locator('#nl-email')).toHaveAttribute('aria-invalid','true');
  await expect(page.locator('#nl-consent')).toHaveAttribute('aria-invalid','true');
  expect(requests).toHaveLength(0);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:info.outputPath('newsletter-validation.png'),fullPage:true});
  await page.locator('#nl-email').fill('player@example.com');
  await expect(page.locator('#nl-email')).not.toHaveAttribute('aria-invalid','true');
  await page.locator('#nl-submit').click();
  await expect(page.locator('#nl-consent')).toBeFocused();
  await page.locator('#nl-consent').press('Space');
  await page.locator('#nl-submit').click();
  await expect(page.locator('#nl-status')).toContainText('przyjęte do obsługi');
  const modal=page.locator('#nl-result-dialog');
  await expect(modal).toBeVisible();
  await expect(modal.locator('#nl-result-title')).toHaveText('Sprawdź swoją subskrypcję');
  await expect(modal).toContainText('Jeżeli ten adres jest już aktywny');
  await expect(modal.locator('#nl-result-check')).toBeVisible();
  await modal.locator('#nl-result-close').click();
  await expect(modal).toBeHidden();
  await openPanel(page,'nl-status-panel');
  await page.locator('#nl-check-email').fill('owner@example.com');
  await expect(page.locator('#nl-request-button')).toBeEnabled();
  await page.locator('#nl-request-button').click();
  await expect(page.locator('#nl-request-status')).toContainText('nie ujawnia statusu subskrypcji');
  await expect(modal).toBeVisible();
  await expect(modal.locator('#nl-result-title')).toHaveText('Sprawdź swoją skrzynkę e-mail');
  await expect(modal.locator('#nl-result-check')).toBeHidden();
  await modal.locator('#nl-result-close').click();
  expect(requests.map(r=>r.path)).toEqual(['/newsletter/subscribe','/newsletter/status-request']);
  expect(requests[1].payload).not.toHaveProperty('consent');
  await expect(page.locator('#nl-consent')).not.toBeChecked();
  expect(await page.locator('.nl-shell').evaluate(node=>node.getBoundingClientRect().right<=innerWidth)).toBe(true);
  if(info.project.name==='mobile')expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
for (const state of ['active','pending','inactive']) {
  test(`proof click reveals ${state}, token removed before request`, async ({page},info) => {
    const requests=await mock(page,()=>({ok:true,state}));
    await page.goto('/newsletter/#status=secret-proof');
    const csp=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(csp.split(';').map(value=>value.trim()).find(value=>value.startsWith('script-src '))).toBe("script-src 'self'");
    await expect(page.locator('#nl-action-button')).toBeHidden();
    expect(page.url()).not.toContain('secret-proof');
    expect(await page.evaluate(()=>JSON.stringify(history.state))).not.toContain('secret-proof');
    await expect.poll(()=>requests.length).toBe(1);
    await expect(page.locator('#nl-action-status')).toContainText({active:'Newsletter aktywny',pending:'Oczekuje na potwierdzenie',inactive:'Newsletter nieaktywny'}[state]);
    await expect(page.locator('#nl-action-status')).toHaveAttribute('aria-live','polite');
    if(state==='active'){
      await expect(page.locator('#nl-action-panel')).toHaveClass(/nl-action-dialog--active/);
      await expect(page.locator('#nl-action-status strong')).toHaveText('Newsletter aktywny');
      await expect(page.locator('#nl-action-status span')).toHaveText('Ten adres jest już aktywny w newsletterze gracz.pl. Nie musisz zapisywać się ponownie.');
      await expect(page.locator('#nl-result-dialog')).toBeHidden();
      await expect(page.locator('#nl-status-followup-link')).toHaveText('Wypisz się z newslettera');
    }else await expect(page.locator('#nl-action-status')).toBeFocused();
    expect(requests).toEqual([{path:'/newsletter/status-check',payload:{token:'secret-proof'}}]);
    await expect(page.locator('#nl-action-title')).toHaveText({active:'Newsletter aktywny',pending:'Oczekuje na potwierdzenie',inactive:'Newsletter nieaktywny'}[state]);
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:info.outputPath('newsletter-status-'+state+'.png'),fullPage:true});
    await page.reload();
    await expect(page.locator('#nl-action-panel')).toBeHidden();
  });
}
test('verified status offers correct self-service action without implicit consent changes',async({page})=>{
  for(const state of ['active','pending','inactive']){
    const requests=await mock(page,()=>({ok:true,state}));
    await page.goto('/newsletter/#status=synthetic-proof-'+state);
    const followup=page.locator('#nl-status-followup');
    await expect(followup).toBeVisible();
    await expect(page.locator('#nl-action-button')).toBeHidden();
    const link=page.locator('#nl-status-followup-link');
    const expected={
      active:['Wypisz się z newslettera','#nl-withdrawal-panel'],
      pending:['Poproś o nowy link potwierdzający','#nl-subscribe-panel'],
      inactive:['Zapisz się ponownie','#nl-subscribe-panel'],
    }[state];
    await expect(link).toHaveText(expected[0]);
    await expect(link).toHaveAttribute('href',expected[1]);
    if(state==='active')await expect(page.locator('#nl-result-dialog')).toBeHidden();
    // Opening a destination form never requests withdrawal or opt-in.
    await link.click();
    await expect(page.locator('#nl-status-followup')).toBeHidden();
    await expect(page.locator('#nl-action-panel')).toBeHidden();
    expect(requests).toEqual([{path:'/newsletter/status-check',payload:{token:'synthetic-proof-'+state}}]);
    await page.reload();
    await expect(page.locator('#nl-status-followup')).toBeHidden();
  }
});

test('same tab hashes, back/forward, stale completion, and confirm/unsubscribe',async({page})=>{
  let release;const held=new Promise(resolve=>{release=resolve;});
  const requests=await mock(page,async(path)=>{
    if(path.endsWith('status-check')){await held;return {ok:true,state:'active'};}
    if(path.endsWith('/confirm'))return {ok:true,state:'subscribed'};
    if(path.endsWith('/unsubscribe'))return {ok:true,state:'unsubscribed'};
    return {ok:false};
  });
  await page.goto('/newsletter/');
  await page.evaluate(()=>{location.hash='status=first-secret';});
  await expect(page.locator('#nl-action-button')).toBeHidden();
  await expect.poll(()=>requests.length).toBe(1);
  await page.evaluate(()=>{location.hash='confirm=second-secret';});
  await expect(page.locator('#nl-action-button')).toHaveText('Potwierdź zapis');
  release();
  await expect(page.locator('#nl-action-title')).toHaveText('Potwierdź zapis do newslettera');
  await page.locator('#nl-action-button').click();
  await expect(page.locator('#nl-action-status')).toContainText(/Newsletter aktywny|Subskrypcja wyłączona/);
    await expect(page.locator('#nl-action-status')).toBeFocused();
  await page.evaluate(()=>{location.hash='unsubscribe=third-secret';});
  await expect(page.locator('#nl-action-button')).toHaveText('Wypisz mnie');
  await page.locator('#nl-action-button').click();
  await expect(page.locator('#nl-action-title')).toHaveText('Subskrypcja wyłączona');
  await page.goBack();
  await expect(page.locator('#nl-action-panel')).toBeHidden();
  expect(page.url()).not.toContain('secret');
  await page.goForward();
  await expect(page.locator('#nl-action-panel')).toBeHidden();
  expect(page.url()).not.toContain('secret');
  expect(requests.map(r=>r.path)).toEqual(['/newsletter/status-check','/newsletter/confirm','/newsletter/unsubscribe']);
});
test('replay, invalid links and unavailable use generic errors',async({page})=>{
  const used=new Set();await mock(page,(_path,{token})=>{
    if(token==='unavailable')return {http:503,ok:false,error:{message:'private diagnostic'}};
    if(used.has(token)||token==='invalid')return {http:400,ok:false,error:{message:'private subscriber record'}};
    used.add(token);return {ok:true,state:'inactive'};
  });
  for(const [index,token] of ['once','once','invalid','unavailable'].entries()) {
    await page.goto('/newsletter/#status='+token);
    if(index===0)await expect(page.locator('#nl-action-status')).toContainText('Newsletter nieaktywny');
    else await expect(page.locator('#nl-action-status')).toContainText(
      token==='unavailable'?'Chwilowy problem':'Poproś o nowy link');
    await expect(page.locator('#nl-action-status')).not.toContainText('private');
    if(token==='unavailable'){
      await expect(page.locator('#nl-action-button')).toBeEnabled();
      await expect(page.locator('#nl-action-button')).toHaveText('Ponów sprawdzenie statusu');
    } else if(index!==0){
      await expect(page.locator('#nl-action-button')).toBeHidden();
    }
  }
  await expect(page.locator('#nl-action-status')).toContainText('Chwilowy problem');
});
test('bounded timeout is ambiguous, no concurrent duplicate request',async({page})=>{
  await page.clock.install();
  const requests=await mock(page,()=>new Promise(()=>{}));
  await page.goto('/newsletter/');
  await openPanel(page,'nl-status-panel');
  await page.locator('#nl-check-email').fill('owner@example.com');
  await page.locator('#nl-request-button').click();
  await page.locator('#nl-status-form').evaluate(form=>{form.dispatchEvent(new Event('submit',{cancelable:true}));});
  await expect.poll(()=>requests.length).toBe(1);
  await page.clock.fastForward(31000);
  await expect(page.locator('#nl-request-status')).toContainText('mogło zostać przyjęte');
  await expect(page.locator('#nl-request-status')).not.toContainText('Spróbuj ponownie');
  expect(requests).toHaveLength(1);
});
test('footer premium validation and duplicate-safe modal',async({page},info)=>{
  const requests=await mock(page);
  await page.goto('/index.html');
  const reject=page.getByRole('button', { name: 'Odrzuć wszystko' });
  if(await reject.count())await reject.click();
  const form=page.locator('form[data-newsletter]').first();
  await form.locator('button[type="submit"]').click();
  await expect(form.locator('[name=email]')).toBeFocused();
  await expect(form.locator('[name=email]')).toHaveAttribute('aria-invalid','true');
  expect(requests).toHaveLength(0);
  await form.locator('[name=email]').fill('player@example.com');
  await form.locator('[name=consent]').check();
  await form.locator('button[type="submit"]').click();
  const dialog=page.locator('#newsletter-success-modal');
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toContainText('Ten adres już jest w naszym newsletterze');
  await expect(dialog).toContainText('Zapisujesz się pierwszy raz? Sprawdź pocztę i potwierdź zapis otrzymanym linkiem.');
  await expect(dialog).not.toContainText('Ten adres już jest w naszym newsletterze');
  await expect(dialog.locator('.newsletter-success__cta[href="/newsletter/#nl-status-panel"]')).toBeVisible();
  await page.screenshot({path:info.outputPath('footer-newsletter-modal.png'),fullPage:false});
  await dialog.locator('[data-newsletter-success-close]').first().click();
  await expect(dialog).toBeHidden();
  expect(requests).toHaveLength(1);
});
test('active email returns immediate Full Max Premium confirmation in footer',async({page})=>{
  const requests=await mock(page,()=>({ok:true,state:'already_subscribed'}));
  await page.goto('/index.html');
  const reject=page.getByRole('button',{name:'Odrzuć wszystko'});
  if(await reject.count())await reject.click();
  const form=page.locator('form[data-newsletter]').first();
  await form.locator('[name=email]').fill('already@example.test');
  await form.locator('[name=consent]').check();
  await form.locator('button[type=submit]').click();
  const dialog=page.locator('#newsletter-success-modal');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('#newsletter-success-title')).toHaveText('Ten adres już jest w naszym newsletterze');
  await expect(dialog).toContainText('Nie wysłano kolejnego linku potwierdzającego');
  await expect(dialog.locator('a[href="/newsletter/#nl-status-panel"]')).toHaveCount(0);
  await expect(dialog.locator('.newsletter-success__cta[data-newsletter-success-close]')).toBeVisible();
  expect(requests.map(r=>r.path)).toEqual(['/newsletter/subscribe']);
});
test('active email immediately shows the correct Premium dialog on newsletter page',async({page})=>{
  const requests=await mock(page,()=>({ok:true,state:'already_subscribed'}));
  await page.goto('/newsletter/');
  await page.locator('#nl-email').fill('already@example.test');
  await page.locator('#nl-consent').check();
  await page.locator('#nl-submit').click();
  const modal=page.locator('#nl-result-dialog');
  await expect(modal).toBeVisible();
  await expect(modal.locator('#nl-result-title')).toHaveText('Ten adres już jest w naszym newsletterze');
  await expect(modal).toContainText('Sprawdziliśmy aktualny status w bazie PostgreSQL');
  await expect(modal.locator('#nl-result-check')).toBeHidden();
  expect(requests.map(r=>r.path)).toEqual(['/newsletter/subscribe']);
});
test('malformed email blocks request and leaving page discards bearer action',async({page})=>{
  const requests=await mock(page);
  await page.goto('/newsletter/');
  await openPanel(page,'nl-status-panel');
  await page.locator('#nl-check-email').fill('broken-address');
  await page.locator('#nl-request-button').click();
  await expect(page.locator('#nl-check-email')).toBeFocused();
  await expect(page.locator('#nl-check-email-error')).toContainText('poprawny adres');
  expect(requests).toHaveLength(0);
  await page.goto('/newsletter/#confirm=leave-secret');
  await expect(page.locator('#nl-action-button')).toBeVisible();
  await page.goto('/polityka-prywatnosci/');
  await page.goBack();
  await expect(page.locator('#nl-action-panel')).toBeHidden();
  expect(page.url()).not.toContain('leave-secret');
  expect(requests).toHaveLength(0);
});
for(const mode of ['confirm','unsubscribe']) for(const status of [400,503,500,502,504]) {
  test(`${mode} HTTP ${status} stops action without claiming completion or inviting retry`,async({page})=>{
    const requests=await mock(page,()=>({http:status,ok:false}));
    await page.goto('/newsletter/#'+mode+'=same-action-token');
    await page.locator('#nl-action-button').click();
    await expect(page.locator('#nl-action-button')).toBeDisabled();
    await expect(page.locator('#nl-action-button')).toBeHidden();
    await expect(page.locator('#nl-action-status')).toBeFocused();
    await expect(page.locator('#nl-action-copy')).not.toContainText('Kliknij');
    await expect(page.locator('#nl-action-title')).toHaveText('Nie potwierdzono operacji');
    await expect(page.locator('#nl-action-status')).not.toContainText('Możesz ponowić');
    await expect(page.locator('#nl-action-title')).not.toHaveText(/Newsletter aktywny|Subskrypcja wyłączona/);
    if(status===503){
      await expect(page.locator('#nl-action-status')).toContainText('Nie potwierdzono zmiany subskrypcji');
      await expect(page.locator('#nl-action-status')).toContainText('Nie ponawiaj teraz');
    }
    await page.evaluate(()=>document.querySelector('#nl-action-button').dispatchEvent(new MouseEvent('click')));
    expect(requests).toEqual([{path:'/newsletter/'+mode,payload:{token:'same-action-token'}}]);
  });
}

// Live F-02 behavior: this test never enables the test-only interactive override.
test('maintenance blocks new submissions but preserves bearer link controls without automatic requests',async({page})=>{
  const outgoing=[];
  await page.route(API+'/**',route=>{outgoing.push(route.request().url());return route.abort();});
  await page.goto('/newsletter/#unsubscribe=synthetic-secret');
  await expect(page.locator('#nl-maintenance-notice')).toBeVisible();
  await expect(page.locator('#nl-submit')).toBeDisabled();
  await expect(page.locator('#nl-request-button')).toBeDisabled();
  await expect(page.locator('#nl-action-button')).toBeEnabled();
  await expect(page.locator('#nl-action-status')).toContainText('Operacje newslettera są chwilowo niedostępne');
  await expect(page.locator('#nl-maintenance-notice a[href^="mailto:"]')).toBeVisible();
  expect(page.url()).not.toContain('synthetic-secret');
  await page.goto('/index.html');
  const form=page.locator('form[data-newsletter]').first();
  await expect(form.locator('button[type="submit"]')).toBeDisabled();
  await expect(form.locator('[data-footer-newsletter-status]')).toContainText('tymczasowo niedostępne');
  // Safe readiness GETs are allowed; no business POST may be triggered during maintenance.
  expect(outgoing.filter(url=>!url.endsWith('/newsletter/ready')&&!url.endsWith('/newsletter/withdrawal-ready'))).toHaveLength(0);
});

for(const mode of ['confirm','unsubscribe','status']) {
  test(`${mode} network failure keeps consent fail-closed and retries only read-only status`,async({page})=>{
    const requests=await mock(page,()=>({network:true}));
    await page.goto('/newsletter/#'+mode+'=synthetic-network');
    if(mode!=='status')await page.locator('#nl-action-button').click();
    await expect(page.locator('#nl-action-title')).toHaveText(
      mode==='status'?'Nie udało się odczytać statusu':'Nie potwierdzono operacji');
    await expect(page.locator('#nl-action-copy')).not.toContainText('Kliknij');
    if(mode==='status'){
      await expect(page.locator('#nl-action-button')).toBeEnabled();
      await expect(page.locator('#nl-action-button')).toHaveText('Ponów sprawdzenie statusu');
    }else{
      await expect(page.locator('#nl-action-button')).toBeHidden();
    }
    await expect(page.locator('#nl-action-status')).toBeFocused();
    if(mode!=='status')
      await page.evaluate(()=>document.querySelector('#nl-action-button').dispatchEvent(new MouseEvent('click')));
    expect(requests).toHaveLength(1);
  });
}


for(const mode of ['confirm','unsubscribe']){
  test(mode+' refuses misleading HTTP 200 success bodies without a final state',async({page})=>{
    const requests=await mock(page,()=>({ok:true,state:'request_received'}));
    await page.goto('/newsletter/#'+mode+'=synthetic-link');
    await page.locator('#nl-action-button').click();
    await expect(page.locator('#nl-action-title')).toHaveText('Nie potwierdzono operacji');
    await expect(page.locator('#nl-action-status')).toBeFocused();
    await expect(page.locator('#nl-action-button')).toBeHidden();
    await expect(page.locator('#nl-action-status')).not.toContainText('została wycofana');
    expect(requests).toEqual([{path:'/newsletter/'+mode,payload:{token:'synthetic-link'}}]);
  });
  test(mode+' refuses HTTP 200 ok:false even if final state is present',async({page})=>{
    const requests=await mock(page,()=>({ok:false,state:mode==='confirm'?'subscribed':'unsubscribed'}));
    await page.goto('/newsletter/#'+mode+'=synthetic-link');
    await page.locator('#nl-action-button').click();
    await expect(page.locator('#nl-action-title')).toHaveText('Nie potwierdzono operacji');
    await expect(page.locator('#nl-action-button')).toBeHidden();
    expect(requests).toHaveLength(1);
  });
}
for(const [mode,state] of [['confirm','already_subscribed'],['confirm','resubscribed'],['confirm','subscribed'],['unsubscribe','unsubscribed']]){
  test(mode+' recognizes only final '+state+' result',async({page})=>{
    const requests=await mock(page,()=>({ok:true,state}));
    await page.goto('/newsletter/#'+mode+'=synthetic-link');
    await page.locator('#nl-action-button').click();
    await expect(page.locator('#nl-action-title')).toHaveText(mode==='confirm'?'Newsletter aktywny':'Subskrypcja wyłączona');
    await expect(page.locator('#nl-action-status')).toBeFocused();
    expect(requests).toHaveLength(1);
  });
}


test('DOI email link opens centered Premium confirmation, with one explicit consent POST',async({page})=>{
  const calls=[];
  await page.route('https://gracz-contact-api.onrender.com/newsletter/ready',route=>
    route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ready:true,configured:true,intakePaused:false,schemaReady:true,newOnly:true})}));
  await page.route('https://gracz-contact-api.onrender.com/newsletter/confirm',route=>{
    calls.push(route.request().postDataJSON());
    return route.fulfill({status:200,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},
      body:JSON.stringify({ok:true,state:'subscribed'})});
  });
  const proof='ni3.912cabea-71cc-4c26-9201-3bd421333333.'+'b'.repeat(43);
  await page.goto('/newsletter/#confirm='+proof);
  const dialog=page.locator('#nl-action-panel');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('open','');
  await expect(dialog.locator('#nl-action-title')).toHaveText('Potwierdź zapis do newslettera');
  await expect(dialog.locator('#nl-action-button')).toBeFocused();
  const bounds=await dialog.boundingBox(),viewport=page.viewportSize();
  expect(bounds).not.toBeNull();
  expect(bounds.y).toBeGreaterThanOrEqual(0);
  expect(bounds.y+bounds.height).toBeLessThanOrEqual(viewport.height+1);
  expect(Math.abs(bounds.y+bounds.height/2-viewport.height/2)).toBeLessThan(3);
  expect(await page.evaluate(()=>scrollY)).toBe(0);
  expect(page.url()).not.toContain(proof);
  expect(calls).toHaveLength(0);
  await dialog.locator('#nl-action-button').click();
  await expect(dialog.locator('#nl-action-title')).toHaveText('Newsletter aktywny');
  await expect(dialog.locator('#nl-action-status')).toContainText('Newsletter aktywny');
  await expect(dialog).toHaveClass(/nl-action-dialog--active/);
  await expect(dialog.locator('#nl-action-status strong')).toHaveText('Newsletter aktywny');
  await expect(dialog.locator('#nl-action-close')).toHaveText('Zrozumiałem');
  expect(calls).toEqual([{token:proof}]);
  await dialog.locator('#nl-action-close').click();
  await expect(dialog).toBeHidden();
});

test('closing DOI window never confirms consent and does not retain the bearer link',async({page})=>{
  const posts=[];
  await page.route('https://gracz-contact-api.onrender.com/newsletter/ready',route=>
    route.fulfill({status:503,contentType:'application/json',
      headers:{'access-control-allow-origin':'*'},body:'{}'}));
  await page.route('https://gracz-contact-api.onrender.com/newsletter/confirm',route=>{
    posts.push(route.request().postDataJSON());return route.abort();
  });
  const proof='ni3.912cabea-71cc-4c26-9201-3bd421333333.'+'c'.repeat(43);
  await page.goto('/newsletter/#confirm='+proof);
  const dialog=page.locator('#nl-action-panel');
  await expect(dialog).toBeVisible();
  await dialog.locator('#nl-action-close').click();
  await expect(dialog).toBeHidden();
  expect(posts).toEqual([]);
  expect(page.url()).not.toContain(proof);
  await page.reload();
  await expect(dialog).toBeHidden();
  expect(posts).toEqual([]);
});

const {test,expect}=require('@playwright/test');
const endpoint='https://gracz-contact-api.onrender.com/contact';
test('footer opens new contact form, validation, retry and accepted submission',async({browser})=>{
  const context=await browser.newContext({viewport:{width:320,height:844},hasTouch:true});
  try{
    const page=await context.newPage();
    const requests=[];
    let fail=true;
    await context.route(endpoint,async route=>{
      const headers={'access-control-allow-origin':'http://127.0.0.1:4173','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type, x-idempotency-key'};
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
      requests.push({body:route.request().postDataJSON(),key:route.request().headers()['x-idempotency-key']});
      await route.fulfill({status:fail?503:200,headers,contentType:'application/json',body:JSON.stringify(fail?{error:{message:'Kanał chwilowo niedostępny.'}}:{ok:true,id:'browser-mock'})});
    });
    await page.goto('/');
    const reject=page.getByRole('button',{name:'Odrzuć wszystko'});
    if(await reject.isVisible())await reject.click();
    await page.locator('#next-mobile-home footer').getByRole('link',{name:'Kontakt',exact:true}).click();
    await expect(page).toHaveURL(/\/kontakt\/$/);
    await expect(page.getByRole('heading',{name:'Kontakt z administratorem'})).toBeVisible();
    await expect(page.locator('#contact-submit')).toBeEnabled();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await page.locator('#contact-submit').click();
    expect(requests).toHaveLength(0);
    await page.locator('[name=name]').fill('Test Gracz');
    await page.locator('[name=email]').fill('gracz@example.com');
    await page.locator('[name=category]').selectOption('Problem techniczny');
    await page.locator('[name=subject]').fill('Test formularza');
    await page.locator('[name=message]').fill('To jest test przeglądarkowy.');
    await expect(page.locator('#contact-count')).toHaveText('28 / 4000');
    await page.locator('[name=acknowledgement]').check();
    await page.locator('#contact-submit').click();
    await expect(page.locator('#contact-status')).toHaveAttribute('data-state','error');
    await expect(page.locator('[name=message]')).toHaveValue('To jest test przeglądarkowy.');
    expect(requests).toHaveLength(1);
    fail=false;
    await page.locator('#contact-submit').click();
    await expect(page.locator('#contact-status')).toHaveAttribute('data-state','success');
    await expect(page.locator('[name=message]')).toHaveValue('');
    expect(requests).toHaveLength(2);
    expect(requests[0].key).toBeTruthy();
    expect(requests[0].key).toBe(requests[1].key);
    expect(requests[1].body).toMatchObject({name:'Test Gracz',email:'gracz@example.com',category:'Problem techniczny',subject:'Test formularza',message:'To jest test przeglądarkowy.',acknowledgement:true,newsletter:false,website:''});
    await page.setViewportSize({width:390,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await page.setViewportSize({width:1280,height:800});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }finally{await context.close();}
});

for(const [width,height] of [[320,568],[360,640],[375,667],[390,844],[414,896],[430,932],[600,800],[601,800],[768,1024],[844,390],[1024,768],[1280,800],[1920,1080]]){
  test('contact responsive '+width+'x'+height,async({page})=>{
    await page.setViewportSize({width,height});
    await page.goto('/kontakt/');
    await expect(page.locator('#contact-submit')).toBeEnabled();
    const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,columns:getComputedStyle(document.querySelector('.fields')).gridTemplateColumns.split(' ').length,controls:[...document.querySelectorAll('.fields input:not([type=checkbox]):not([name=website]),.fields select,.fields textarea,#contact-submit')].map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,height:r.height,font:parseFloat(getComputedStyle(e).fontSize)}})}));
    expect(layout.overflow).toBe(false);
    expect(layout.columns).toBe(width<=600?1:2);
    for(const c of layout.controls){expect(c.left).toBeGreaterThanOrEqual(0);expect(c.right).toBeLessThanOrEqual(width+1);expect(c.height).toBeGreaterThanOrEqual(44);expect(c.font).toBeGreaterThanOrEqual(16);}
    await page.locator('#contact-submit').scrollIntoViewIfNeeded();
    await expect(page.locator('#contact-submit')).toBeInViewport();
  });
}

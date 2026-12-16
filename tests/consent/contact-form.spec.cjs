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

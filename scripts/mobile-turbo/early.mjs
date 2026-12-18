// Functional race test. Network interception is restricted to this test, never used for timing.
import assert from 'node:assert/strict';
import { record } from './metrics.mjs';

export async function earlyTaps(browser, origin) {
  for (const [module,selector,target] of [
    ['account-dialogs','[data-account-open="login"]','dialog.account-dialog[open] [data-action="login"]'],
    ['account-dialogs','[data-account-open="register"]','dialog.account-dialog[open] [data-action="register"]'],
    ['home','.quick-start-link','#quick-sheet[open] .quick-game']
  ]) {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'pl-PL'});
    page.setDefaultTimeout(7500);
    let release, blocked = false;
    const pending = new Promise(resolve => { release = resolve; });
    try {
      await page.route('**/next-mobile-home/'+module+'.mjs*', async route => {
        blocked = true;
        await pending;
        await route.continue();
      });
      await page.goto(origin+'/', {waitUntil:'domcontentloaded'});
      const reject = page.locator('[data-gcc-reject]').first();
      if (await reject.isVisible()) await reject.click();
      await page.locator('#next-mobile-home '+selector+':visible').first().tap();
      assert.ok(blocked);
      assert.equal(page.url(), origin+'/');
      release();
      await page.locator('#next-mobile-home '+target).first().waitFor();
      record({origin,selector,pass:true});
    } finally { release(); await page.close(); }
  }
}

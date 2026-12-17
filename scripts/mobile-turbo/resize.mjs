// Diagnostic only, never mixed with performance results. Read anonymous LIVE views.
// Vary the desktop-only stylesheet in browser memory and compare a fresh load with resize.
import { webkit } from 'playwright-core';
import { record } from './metrics.mjs';

export async function inspectResize() {
  const browser = await webkit.launch();
  try {
    for (const path of ['/gry/gomoku/', '/panel-gracza/#start', '/gry/gomoku/boty/?quick=1&bot=N1&minutes=7']) {
      const page = await browser.newPage({ viewport: {width:430,height:844}, isMobile:true,
        hasTouch:true,locale:'pl-PL',reducedMotion:'reduce' });
      await page.goto('https://gracz-next-mobile-panel.onrender.com'+path);
      await page.locator('header.site:visible').first().waitFor();
      const board = path.startsWith('/gry/');
      const box = page.locator(board ? '[data-game-board]' : '[data-panel-section="start"] a[href="#partie"]').first();
      await box.waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      for (const mode of ['original','desktop-only','restored']) {
        await page.evaluate(mode => {
          const stylesheet = document.querySelector('link[href="/portal/footer.css"]');
          if (mode === 'desktop-only') stylesheet.media = '(min-width: 801px)';
          if (mode === 'restored') stylesheet.media = 'all';
        }, mode);
        for (const width of [430,320,360,375,390,414,430]) {
          await page.setViewportSize({width,height:844});
          await page.waitForTimeout(140);
          const rect = await box.boundingBox();
          record({engine:'webkit',path,mode,width,boxWidth:rect.width,boxHeight:rect.height});
        }
      }
      await page.close();
    }
  } finally { await browser.close(); }
}

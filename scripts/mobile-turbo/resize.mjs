// Diagnostic only, never mixed with performance results. Anonymous, published views only.
// Compare fresh mobile viewports with the same page after rotating/resizing in WebKit.
import { webkit } from 'playwright-core';
import { record } from './metrics.mjs';

export async function inspectResize() {
  const browser = await webkit.launch();
  const widths = [320,360,375,390,414,430];
  try {
    for (const path of ['/gry/gomoku/', '/panel-gracza/#start', '/gry/gomoku/boty/?quick=1&bot=N1&minutes=7']) {
      const page = await browser.newPage({ viewport: {width:430,height:844}, isMobile:true,
        hasTouch:true,locale:'pl-PL',reducedMotion:'reduce' });
      const board = path.startsWith('/gry/');
      const box = page.locator(board ? '[data-game-board]' : '[data-mobile-panel="start"] a[href="#partie"]:visible').last();
      for (const mode of ['fresh','original','desktop-only','intrinsic','restored']) {
        for (const width of widths) {
          await page.setViewportSize({width,height:844});
          if (mode === 'fresh') {
            await page.goto('https://gracz-next-mobile-panel.onrender.com'+path);
            await page.locator('header.site:visible').first().waitFor();
            await box.waitFor();
            await page.evaluate(() => document.fonts.ready.then(() => undefined));
          } else if (width === widths[0]) {
            await box.evaluate((el,mode) => {
              const stylesheet = document.querySelector('link[href="/portal/footer.css"]');
              if (mode === 'desktop-only') stylesheet.media = '(min-width: 801px)';
              if (mode === 'restored') stylesheet.media = 'all';
              if (!['intrinsic','restored'].includes(mode)) return;
              const adjust = mode === 'intrinsic';
              if (el.hasAttribute('data-game-board')) {
                el.parentElement.style.containerType = adjust ? 'inline-size' : '';
                el.style.height = adjust ? 'min(100cqw, var(--mobile-board-size))' : '';
              } else {
                const grid = el.parentElement;
                grid.style.display = adjust ? 'flex' : '';
                grid.style.flexWrap = adjust ? 'wrap' : '';
                for (const link of grid.children) link.style.flex = adjust ? '0 0 calc(50% - 4px)' : '';
              }
            }, mode);
          }
          await page.waitForTimeout(140);
          const rect = await box.boundingBox();
          record({engine:'webkit',path,mode,width,boxWidth:rect.width,boxHeight:rect.height});
        }
      }
      await page.close();
    }
  } finally { await browser.close(); }
}

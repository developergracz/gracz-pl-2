/* Select one homepage CSS file synchronously during HTML parsing.
 * Parser-inserted stylesheets are render-blocking: no unstyled first paint.
 * The approved full stylesheet is retained for no-JS visitors. */
(() => {
  "use strict";
  const media = window.matchMedia("(max-width:680px)");
  const mobileHref = "/assets/home-lcp-bundle-r1-mobile.css?v=20261106-mobile-v1&game-boards=r1&five-premium-cards=r1&chess-hover-preview=r2&checkers-hover-preview=r1&gomoku-hover-preview=r1&thousand-poker-hover-preview=r1&academy-graphics=r1&news-graphics=r1&large-news-restored=r1";
  const fullHref = "/assets/home-lcp-bundle-r1.css?v=css-lcp-20261106-unused-css-prune-r1&game-boards=r1&five-premium-cards=r1&chess-hover-preview=r2&checkers-hover-preview=r1&gomoku-hover-preview=r1&thousand-poker-hover-preview=r1&academy-graphics=r1&news-graphics=r1&large-news-restored=r1";
  const direct = matchMedia("(max-width: 680px), (min-width: 560px) and (max-width: 1100px) and (max-height: 600px) and (orientation: landscape) and (pointer: coarse)");
  const fastHref = "/assets/home-direct-mobile-shell-r5.css?v=r5";
  const supportsDirect = location.pathname === "/" &&
    "shadowRootMode" in HTMLTemplateElement.prototype &&
    !document.documentElement.hasAttribute("data-classic-home");
  const classicHref = () => media.matches ? mobileHref : fullHref;
  const selectedHref = () => supportsDirect && direct.matches &&
    !document.documentElement.hasAttribute("data-classic-home") ? fastHref : classicHref();
  const selected = selectedHref();
  // This script is synchronous in <head>; document.write injects a parser-
  // inserted stylesheet, unlike appendChild which caused an observed CLS.
  document.write('<link rel="stylesheet" data-home-css-viewport href="' + selected + '">');
  const switchAtBreakpoint = () => {
    const link = document.querySelector("link[data-home-css-viewport]");
    const href = selectedHref();
    if (link && link.getAttribute("href") !== href) link.href = href;
  };
  for (const query of [media, direct]) {
    if (query.addEventListener) query.addEventListener("change", switchAtBreakpoint);
    else if (query.addListener) query.addListener(switchAtBreakpoint);
  }
  // Load the classic bundle before revealing the fallback after a mobile CSS error.
  window.graczRestoreClassicHome = () => {
    if (document.documentElement.hasAttribute("data-classic-home")) return;
    const link = document.querySelector("link[data-home-css-viewport]");
    const reveal = () => { document.documentElement.dataset.classicHome = ""; };
    if (!link || link.getAttribute("href") === classicHref()) { reveal(); return; }
    link.addEventListener("load", reveal, { once: true });
    link.addEventListener("error", reveal, { once: true });
    link.href = classicHref();
  };
})();

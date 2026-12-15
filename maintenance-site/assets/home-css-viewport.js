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
  // Set the classic marker during parsing, before any body markup can paint.
  // Mobile behavior can now initialize from a deferred script.
  if (!supportsDirect) document.documentElement.dataset.classicHome = "";
  const classicHref = () => media.matches ? mobileHref : fullHref;
  const selectedHref = () => supportsDirect && direct.matches &&
    !document.documentElement.hasAttribute("data-classic-home") ? fastHref : classicHref();
  // Shared guard for classic-only interactive scripts. On mobile they must
  // not create extra stylesheets, import pieces, or run invisible timers.
  // On resize/fallback each initializer still runs exactly once.
  window.graczWhenClassicHome = (initialize) => {
    const active = () => selectedHref() === fastHref;
    if (!active()) { initialize(); return; }
    const observer = new MutationObserver(resume);
    function resume() {
      if (active()) return;
      observer.disconnect();
      if (direct.removeEventListener) direct.removeEventListener("change", resume);
      else direct.removeListener(resume);
      initialize();
    }
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-classic-home"] });
    if (direct.addEventListener) direct.addEventListener("change", resume);
    else direct.addListener(resume);
  };
  const selected = selectedHref();
  const ownerHref = "/assets/home-owner-next-approved-20261122.css?v=direct-mobile-r3";
  const ownerMarkup = '<link rel="stylesheet" data-home-owner-css href="' + ownerHref + '">';
  // This script is synchronous in <head>; document.write injects a parser-
  // inserted stylesheet, unlike appendChild which caused an observed CLS.
  document.write('<link rel="stylesheet" data-home-css-viewport href="' + selected + '">' +
    (selected === fastHref ? "" : ownerMarkup));
  // These scripts have no mobile-shadow behavior. On initial classic navigation
  // keep parser-inserted defer semantics; on fallback/resize fetch once the
  // classic view is needed. No extra loader request is introduced.
  const classicScripts = ["/assets/home.js?v=mobile-critical-r10b","/assets/newsletter-interactive-r30-loader.js?v=mobile-r10c","/assets/home-owner-next-rotator-20261122.js?v=mobile-critical-r8"];
  if (selected !== fastHref) {
    document.write(classicScripts.map(src => '<script src="' + src + '" defer><\\/script>').join(""));
  } else {
    window.graczWhenClassicHome(() => {
      const load = () => {
        for (const src of classicScripts) {
          const script = document.createElement("script");
          script.src = src;
          script.async = false;
          document.head.appendChild(script);
        }
      };
      if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load, { once: true });
      else load();
    });
  }
  let ownerReady;
  function ensureOwnerStyles() {
    const existing = document.querySelector("link[data-home-owner-css]");
    if (existing && existing.sheet) return Promise.resolve();
    if (ownerReady) return ownerReady;
    ownerReady = new Promise(resolve => {
      const link = existing || document.createElement("link");
      link.addEventListener("load", resolve, { once: true });
      link.addEventListener("error", resolve, { once: true });
      if (!existing) {
        link.rel = "stylesheet";
        link.dataset.homeOwnerCss = "";
        link.href = ownerHref;
        document.head.appendChild(link);
      }
    });
    return ownerReady;
  }
  let restoring = false;
  const switchAtBreakpoint = () => {
    if (restoring) return;
    const link = document.querySelector("link[data-home-css-viewport]");
    const href = selectedHref();
    if (href !== fastHref) ensureOwnerStyles();
    if (link && link.getAttribute("href") !== href) link.href = href;
  };
  for (const query of [media, direct]) {
    if (query.addEventListener) query.addEventListener("change", switchAtBreakpoint);
    else if (query.addListener) query.addListener(switchAtBreakpoint);
  }
  // Load the classic bundle before revealing the fallback after a mobile CSS error.
  window.graczRestoreClassicHome = () => {
    if (restoring || document.documentElement.hasAttribute("data-classic-home")) return;
    restoring = true;
    const link = document.querySelector("link[data-home-css-viewport]");
    const bundleReady = new Promise(resolve => {
      if (!link || (link.getAttribute("href") === classicHref() && link.sheet)) { resolve(); return; }
      link.addEventListener("load", resolve, { once: true });
      link.addEventListener("error", resolve, { once: true });
      if (link.getAttribute("href") !== classicHref()) link.href = classicHref();
    });
    Promise.all([bundleReady, ensureOwnerStyles()]).then(() => {
      document.documentElement.dataset.classicHome = "";
      restoring = false;
    });
  };
})();

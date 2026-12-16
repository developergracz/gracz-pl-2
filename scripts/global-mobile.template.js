(() => {
  'use strict';
  /* components */
  const mobile = matchMedia(components.media);
  const portal = document.querySelector('[data-mobile-portal]') !== null;
  const header = document.querySelector('[data-global-header]');
  const footer = document.querySelector('[data-global-footer]');
  if (!header || !footer || header.shadowRoot) return;

  function render(host, markup) {
    const shadow = host.attachShadow({mode:'open'});
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = components.stylesheet;
    const container = document.createElement('div');
    container.className = 'mobile-document';
    container.innerHTML = markup;
    if (portal) {
      // Only public website links change origin. Keep the panel, fragment actions
      // and the on-device R3 search on their original destinations.
      for (const link of container.querySelectorAll('a[href^="/"]')) {
        link.href = new URL(link.getAttribute('href'), 'https://gracz.pl/').href;
      }
    }
    style.addEventListener('error', () => document.body.dataset.mobileFallback = '');
    // Do not transition from unstyled inherited page colours on a cold load.
    container.hidden = true;
    style.addEventListener('load', () => { container.hidden = false; }, {once:true});
    shadow.append(style, container);
    return shadow;
  }

  /* dialogs */

  function mount() {
    if (!mobile.matches) return;
    mobile.removeEventListener('change', mount);
    const root = render(header, components.header);
    const bottom = render(footer, components.footer);
    mountAccountDialogs(root);
    /* search */
    /* controls */

    // The hosts are siblings of the original page. Mirror the homepage rule
    // that shields the content under an open popover, including touch gestures.
    function sync() {
      document.body.toggleAttribute('data-mobile-popover', mobile.matches && controls.some(d => d.open));
    }
    controls.forEach(detail => detail.addEventListener('toggle', sync));
    mobile.addEventListener('change', () => {
      if (!mobile.matches) {
        controls.forEach(detail => detail.open = false);
        root.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
      }
      sync();
    });
    menuDetails.addEventListener('click', event => {
      if (event.target.closest('a:not([data-menu-search])')) menuDetails.open = false;
    });
    bottom.querySelector('[data-mobile-cookie-settings]').addEventListener('click', async () => {
      if (!window.GraczCookieConsent) {
        // Contact, newsletter and the separate panel origin have no analytics.
        // Load preferences only on explicit request. Never enable tracking here.
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = '/assets/cookie-consent.css';
        document.head.append(css);
        await import('/assets/cookie-consent.js?settings-only');
      }
      window.GraczCookieConsent.open();
    });
  }
  mobile.addEventListener('change', mount);
  mount();
})();

(() => {
  'use strict';
  /* components */
  const mobile = matchMedia(components.media);
  const portal = document.querySelector('[data-mobile-portal]') !== null;
  const header = document.querySelector('[data-global-header]');
  const footer = document.querySelector('[data-global-footer]');
  if (!header || !footer || header.shadowRoot) return;

  const state = document.documentElement.dataset;
  let loaded = 0;
  let wired = false;
  function fallback() {
    state.globalMobile = 'fallback';
    document.body.dataset.mobileFallback = '';
  }
  function ready() {
    if (wired && loaded === 2 && state.globalMobile === 'pending') state.globalMobile = 'ready';
  }

  function render(host, markup) {
    const shadow = host.attachShadow({mode:'open'});
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = components.stylesheet;
    const sheets = [style];
    // This small stylesheet belongs only to subpages with the extra action
    // row. The homepage's critical stylesheet is kept byte-for-byte unchanged.
    if (markup.includes('class="global-mobile-actions"')) {
      const actionsStyle = document.createElement('link');
      actionsStyle.rel = 'stylesheet';
      actionsStyle.href = components.actionsStylesheet;
      sheets.push(actionsStyle);
    }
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
    // Wait for all styles in this host, including the subpage-only sheet.
    container.hidden = true;
    let pending = sheets.length;
    for (const sheet of sheets) {
      sheet.addEventListener('error', fallback, {once:true});
      sheet.addEventListener('load', () => {
        if (--pending === 0) { container.hidden = false; loaded++; ready(); }
      }, {once:true});
    }
    shadow.append(...sheets, container);
    return shadow;
  }

  /* dialogs */

  function mount() {
    if (!mobile.matches || state.globalMobile === 'fallback') return;
    mobile.removeEventListener('change', mount);
    state.globalMobile = 'pending';
    setTimeout(() => { if (state.globalMobile === 'pending') fallback(); }, 5000);
    // The portal homepage already has its own action row. Do not duplicate it.
    const ownActions = document.querySelector('.intro > .intro-row');
    const root = render(header, components.header + (ownActions ? '' : components.actions));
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
    wired = true;
    ready();
  }
  mobile.addEventListener('change', mount);
  mount();
})();

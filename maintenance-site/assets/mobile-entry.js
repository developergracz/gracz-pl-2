/* Early mobile entry; keep the current document visible during navigation. */
(function () {
  'use strict';
  if (window.location.pathname !== '/' || !window.matchMedia('(max-width: 680px)').matches) return;
  try {
    window.location.replace('https://gracz-next-mobile-panel.onrender.com/portal/mobile-home-original-bots.html');
  } catch (error) { /* Leave the original homepage available. */ }
}());

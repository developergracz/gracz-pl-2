// Keep the legacy shell available if the shared mobile entry cannot start.
(() => {
  const root = document.documentElement;
  if (!matchMedia('(max-width: 680px), (min-width: 560px) and (max-width: 1100px) and (max-height: 600px) and (orientation: landscape) and (pointer: coarse)').matches) return;
  root.dataset.globalMobile = 'pending';
  const sheet = document.createElement('link');
  sheet.rel = 'preload';
  sheet.as = 'style';
  sheet.href = '/assets/next-mobile-home/home.min.css?v=critical-r9-menu-touch-r11-play-mode-r1-tournaments-r1-heading-r1-compact-r1-header-r2-actions-r1-piece-layer-r1-footer-r3-pause-r1';
  document.head.append(sheet);
  setTimeout(() => {
    if (root.dataset.globalMobile === 'pending') root.dataset.globalMobile = 'fallback';
  }, 5000);
})();

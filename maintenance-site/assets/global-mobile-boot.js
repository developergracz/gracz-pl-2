// Keep the legacy shell available if the shared mobile entry cannot start.
(() => {
  const root = document.documentElement;
  if (!matchMedia('(max-width: 680px), (min-width: 560px) and (max-width: 1100px) and (max-height: 600px) and (orientation: landscape) and (pointer: coarse)').matches) return;
  root.dataset.globalMobile = 'pending';
  setTimeout(() => {
    if (root.dataset.globalMobile === 'pending') root.dataset.globalMobile = 'fallback';
  }, 5000);
})();

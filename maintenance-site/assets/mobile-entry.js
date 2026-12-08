/* Early mobile entry; run before the homepage body is parsed. */
(function () {
  'use strict';
  if (window.location.pathname !== '/' || !window.matchMedia('(max-width: 680px)').matches) return;
  var root = document.documentElement;
  var previous = root.style.display;
  root.style.display = 'none';
  function restore() { root.style.display = previous; }
  // Restore only if this document is still active; an error on the destination is not recoverable here.
  window.setTimeout(restore, 8000);
  window.addEventListener('pageshow', function (event) { if (event.persisted) restore(); });
  try {
    window.location.replace('https://gracz-next-mobile-panel.onrender.com/portal/mobile-home-original-bots.html');
  } catch (error) { restore(); }
}());

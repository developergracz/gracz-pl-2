/* Render the mobile entry before starting the cross-origin navigation. */
(function () {
  'use strict';
  if (window.location.pathname !== '/' || !window.matchMedia('(max-width: 680px)').matches) return;
  var status = document.querySelector('.mobile-entry-status');
  var portal = status.querySelector('a');
  var root = document.documentElement;
  var navigating = false;

  root.classList.add('mobile-entry-pending');
  status.hidden = false;

  function navigate() {
    if (navigating) return;
    navigating = true;
    document.removeEventListener('visibilitychange', navigateWhenHidden);
    try { window.location.replace(portal.href); }
    catch (error) {
      root.classList.remove('mobile-entry-pending');
      status.hidden = true;
    }
  }

  function navigateWhenHidden() {
    if (document.hidden) navigate();
  }

  if (document.hidden) navigate();
  else {
    document.addEventListener('visibilitychange', navigateWhenHidden);
    window.requestAnimationFrame(function () { window.requestAnimationFrame(navigate); });
  }
}());

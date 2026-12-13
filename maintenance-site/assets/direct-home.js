(() => {
  if (
    location.pathname !== "/" ||
    !("shadowRootMode" in HTMLTemplateElement.prototype)
  ) {
    document.documentElement.dataset.classicHome = "";
    return;
  }

  const mobile = matchMedia(
    "(max-width: 680px), (min-width: 560px) and (max-width: 1100px) and (max-height: 600px) and (orientation: landscape) and (pointer: coarse)",
  );

  document.addEventListener(
    "DOMContentLoaded",
    () => {
      const root = document.getElementById("next-mobile-home").shadowRoot;
      function initialize() {
        if (!mobile.matches) return;
        mobile.removeEventListener("change", initialize);
        import("./next-mobile-home/home.mjs").then(({ mountMobileHome }) =>
          mountMobileHome(root),
        );
      }
      mobile.addEventListener("change", initialize);
      initialize();
    },
    { once: true },
  );
})();

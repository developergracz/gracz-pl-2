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
  const restoreClassic = () => {
    if (typeof window.graczRestoreClassicHome === "function") window.graczRestoreClassicHome();
    else document.documentElement.dataset.classicHome = "";
  };
  document.addEventListener(
    "DOMContentLoaded",
    () => {
      const root = document.getElementById("next-mobile-home")?.shadowRoot;
      if (!root) { restoreClassic(); return; }
      function initialize() {
        if (!mobile.matches) return;
        mobile.removeEventListener("change", initialize);
        const styles = root.querySelector('link[rel="stylesheet"]');
        styles.addEventListener(
          "error",
          () => {
            restoreClassic();
          },
          { once: true },
        );
        // The declarative shadow root already owns the stylesheet. Detect an
        // earlier failed request as well as future errors.
        const checkStyles = () => {
          if (!styles.sheet) restoreClassic();
        };
        if (document.readyState === "complete") checkStyles();
        else window.addEventListener("load", checkStyles, { once: true });
        // Keep the search panel local and lazy; never fetch the public corpus before opening it.
        const searchDetails = root.getElementById("home-search");
        const searchPanel = root.getElementById("home-public-search");
        let searchMount;
        const openSearch = () => {
          if (!searchDetails?.open || !searchPanel || searchMount) return;
          searchMount = import("./next-mobile-home/public-search.mjs?v=search-r1")
            .then(({ mountSearch }) => mountSearch(searchPanel))
            .catch(() => {
              searchPanel.textContent = "Nie udało się uruchomić wyszukiwarki. Zamknij i otwórz ją ponownie.";
              searchMount = undefined;
            });
        };
        searchDetails?.addEventListener("toggle", openSearch);
        openSearch();
        import("./next-mobile-home/account-dialogs.mjs?v=account-r1").then(({ mountAccountDialogs }) =>
          mountAccountDialogs(root),
        );
        import("./next-mobile-home/home.mjs?v=mobile-r10b").then(({ mountMobileHome }) =>
          mountMobileHome(root),
        );
      }
      mobile.addEventListener("change", initialize);
      initialize();
    },
    { once: true },
  );
})();

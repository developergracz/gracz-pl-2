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
          searchMount = (async () => {
            const stylesheet = document.createElement("link");
            stylesheet.rel = "stylesheet";
            stylesheet.href = "/assets/next-mobile-home/search-r3.css?v=compact-r2";
            const styled = new Promise((resolve, reject) => {
              stylesheet.addEventListener("load", resolve, {once:true});
              stylesheet.addEventListener("error", () => { stylesheet.remove(); reject(new Error("search styles")); }, {once:true});
            });
            root.append(stylesheet);
            await Promise.all([styled, import("/assets/search-index.js?v=r4-complete")]);
            await import("/assets/search.js?v=r4-complete");
            window.GraczSearch.mountMobile(searchPanel);
            // The common R3 engine starts its public corpus after mount.
          })()
            .catch(() => {
              searchPanel.textContent = "Nie udało się uruchomić wyszukiwarki. Zamknij i otwórz ją ponownie.";
              searchMount = undefined;
            });
        };
        // The menu entry and the magnifier open the same local R3 panel.
        // Keep a useful URL fallback; normal taps never load the old gate.
        const menuDetails = root.getElementById("home-menu");
        menuDetails?.querySelector("[data-menu-search]")?.addEventListener("click", event => {
          if (!searchDetails || event.defaultPrevented || event.button !== 0 ||
              event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          event.stopPropagation();
          menuDetails.open = false;
          searchDetails.open = true;
          searchDetails.querySelector("summary")?.focus({preventScroll:true});
          openSearch();
        });
        searchDetails?.addEventListener("toggle", openSearch);
        if (new URLSearchParams(location.search).get("mobile-search") === "1" && searchDetails) searchDetails.open = true;
        document.addEventListener("keydown", event => {
          if (!mobile.matches || !searchDetails) return;
          const target = event.composedPath()[0];
          const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName || "") || target?.isContentEditable;
          if (root.querySelector("dialog[open]")) return;
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
            event.preventDefault(); searchDetails.open = !searchDetails.open;
          } else if (!typing && event.key === "/" && !searchDetails.open) {
            event.preventDefault(); searchDetails.open = true;
          }
        });
        openSearch();
        import("./next-mobile-home/account-dialogs.mjs?v=account-r1").then(({ mountAccountDialogs }) =>
          mountAccountDialogs(root),
        );
        import("./next-mobile-home/home.mjs?v=mobile-r10b-search-r3-menu-touch-r3-play-mode-r1").then(({ mountMobileHome }) =>
          mountMobileHome(root),
        );
      }
      mobile.addEventListener("change", initialize);
      initialize();
    },
    { once: true },
  );
})();

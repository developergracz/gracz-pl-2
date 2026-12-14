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
  const stylesheet = "/assets/next-mobile-home/home.css?v=first-paint-r1";
  if (mobile.matches) {
    const styles = document.createElement("link");
    styles.rel = "preload";
    styles.as = "style";
    styles.href = stylesheet;
    document.head.append(styles);
  }

  document.addEventListener(
    "DOMContentLoaded",
    () => {
      const root = document.getElementById("next-mobile-home").shadowRoot;
      function initialize() {
        if (!mobile.matches) return;
        mobile.removeEventListener("change", initialize);
        const styles = document.createElement("link");
        styles.rel = "stylesheet";
        styles.href = stylesheet;
        styles.addEventListener(
          "error",
          () => {
            document.documentElement.dataset.classicHome = "";
          },
          { once: true },
        );
        root.prepend(styles);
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

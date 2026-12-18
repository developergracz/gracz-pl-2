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

        // Keep the original action links in flow until they reach the bar.
        // Only a deliberate vertical gesture on the docked row toggles the header.
        const portrait = matchMedia("(max-width: 680px) and (orientation: portrait)");
        const mobileDocument = root.querySelector(".mobile-document");
        const intro = mobileDocument?.querySelector("main > .intro");
        const actionRow = intro?.querySelector(".intro-row");
        const header = mobileDocument?.querySelector("header.site");
        if (mobileDocument && intro && actionRow && header) {
          let touch = null;
          const restoreHeader = () => mobileDocument.removeAttribute("data-header-collapsed");
          const docked = () => mobileDocument.hasAttribute("data-actions-docked");
          const collapseHeader = () => {
            if (docked() && !header.querySelector("details[open]") && !root.querySelector("dialog[open]"))
              mobileDocument.setAttribute("data-header-collapsed", "");
          };
          const syncDock = () => {
            if (!portrait.matches || !styles.sheet || window.scrollY <= 0) {
              mobileDocument.removeAttribute("data-actions-docked");
              restoreHeader();
              touch = null;
              return;
            }
            // The fixed row is replaced by a grid item of identical height.
            const h = actionRow.offsetHeight;
            if (!h) return;
            const y = docked() ? intro.getBoundingClientRect().bottom - h : actionRow.getBoundingClientRect().top;
            if (y <= header.offsetHeight + 0.5) {
              mobileDocument.setAttribute("data-actions-docked", "");
            } else {
              mobileDocument.removeAttribute("data-actions-docked");
              restoreHeader();
              touch = null;
            }
          };
          let frame = 0;
          const scheduleDock = () => {
            if (frame) return;
            frame = requestAnimationFrame(() => { frame = 0; syncDock(); });
          };
          window.addEventListener("scroll", scheduleDock, {passive:true});
          window.addEventListener("resize", scheduleDock, {passive:true});
          portrait.addEventListener("change", scheduleDock);
          window.addEventListener("load", scheduleDock, {once:true});
          document.fonts.ready.then(scheduleDock);
          scheduleDock();
          actionRow.addEventListener("touchstart", event => {
            touch = null;
            if (!docked() || event.touches.length !== 1) return;
            const t = event.touches[0];
            touch = {id:t.identifier, x:t.clientX, y:t.clientY, moved:false};
          }, {passive:true});
          actionRow.addEventListener("touchmove", event => {
            if (!touch || event.touches.length !== 1) { touch = null; return; }
            const t = event.touches[0];
            if (t.identifier !== touch.id) { touch = null; return; }
            if (Math.hypot(t.clientX-touch.x,t.clientY-touch.y) > 8) touch.moved = true;
            if (touch.moved && event.cancelable) event.preventDefault();
          }, {passive:false});
          actionRow.addEventListener("touchend", event => {
            const start = touch;
            touch = null;
            if (!start || !docked()) return;
            const t = Array.from(event.changedTouches).find(t => t.identifier === start.id);
            if (!t) return;
            const dx = t.clientX-start.x, dy = t.clientY-start.y;
            if (start.moved || Math.hypot(dx,dy)>8) {
              // Never follow a link when the user's intention was a swipe.
              if (event.cancelable) event.preventDefault();
              if (Math.abs(dy) >= 24 && Math.abs(dy) > Math.abs(dx)) {
                if (dy < 0) collapseHeader();
                else restoreHeader();
              }
            }
          }, {passive:false});
          actionRow.addEventListener("touchcancel", () => { touch = null; });
          actionRow.addEventListener("keydown", event => {
            if (event.key === "Escape") restoreHeader();
          });
          header.querySelectorAll("details").forEach(details => {
            details.addEventListener("toggle", () => { if (details.open) restoreHeader(); });
          });
        }

        // A single hint for the public page the visitor actually targets.
        // Never fetch account data, session URLs, game scripts or other documents here.
        const hinted = new Set();
        const hint = event => {
          const anchor = event.target.closest?.("a[href]");
          const network = navigator.connection;
          if (!anchor || !mobile.matches || document.hidden || !navigator.onLine ||
              network?.saveData || /2g|3g/.test(network?.effectiveType || "")) return;
          const link = document.createElement("link");
          if (anchor.origin === "https://gracz-next-mobile-panel.onrender.com" &&
              ["/panel-gracza/", "/nowy-stol/"].includes(anchor.pathname)) {
            link.rel = "dns-prefetch";
            link.href = anchor.origin;
          } else if (anchor.origin === location.origin && !anchor.search &&
                     ["/gry/", "/poradniki/"].includes(anchor.pathname)) {
            link.rel = "prefetch";
            link.as = "style";
            link.href = anchor.pathname === "/gry/" ? "/assets/gry.css?v=thumbfix-r2-turbo1" : "/assets/poradniki.css?v=corr-r2-turbo1";
          } else return;
          if (hinted.has(link.href)) return;
          hinted.add(link.href);
          document.head.append(link);
        };
        root.addEventListener("pointerdown", hint, {passive:true});
        root.addEventListener("focusin", hint);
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
            // Fetch in parallel, evaluate the index before the engine. Warm the
            // allowlisted snapshot only after the visitor opens the search UI.
            const modules = ["/assets/next-mobile-home/public-snapshot.mjs?v=turbo-1"];
            if (!window.GraczSearch) modules.push("/assets/search.js?v=r4-complete-turbo1");
            for (const href of modules) {
              if (document.querySelector('link[rel="modulepreload"][href="' + href + '"]')) continue;
              const preload = document.createElement("link");
              preload.rel = "modulepreload";
              preload.href = href;
              document.head.append(preload);
            }
            await Promise.all([styled, import("/assets/search-index.js?v=r4-complete")]);
            await import("/assets/search.js?v=r4-complete-turbo1");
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
        // During module loading keep one pending tap per control group. Native
        // links still work on import failure and modified clicks stay native.
        function mountWhenReady(selector, module, mount) {
          let pending;
          const remember = event => {
            const link = event.target.closest?.(selector);
            if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
                event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            pending = link;
          };
          root.addEventListener("click", remember, true);
          const finish = () => {
            root.removeEventListener("click", remember, true);
            if (pending?.isConnected && mobile.matches && !document.hidden &&
                !root.querySelector("dialog[open]")) pending.click();
          };
          module.then(mount).then(finish, finish);
        }
        mountWhenReady("[data-account-open]",
          import("./next-mobile-home/account-dialogs.mjs?v=account-r1"),
          ({ mountAccountDialogs }) => mountAccountDialogs(root));
        mountWhenReady(".quick-start-link",
          import("./next-mobile-home/home.mjs?v=mobile-r10b-search-r3-menu-touch-r3-play-mode-r1-piece-layer-r1-pause-r1-turbo1"),
          ({ mountMobileHome }) => mountMobileHome(root));
      }
      mobile.addEventListener("change", initialize);
      initialize();
    },
    { once: true },
  );
})();

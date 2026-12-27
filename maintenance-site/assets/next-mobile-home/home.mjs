/* GRACZ NEXT mobile homepage, developergracz/gracz-next@b007f4272dcf41e2e06ff8ac9ffaed934acc1538. */
import { BOTS } from "./bot-catalog.mjs";

const GAME_ORIGIN = "https://gracz-next-mobile-panel.onrender.com";
// Player-vs-player tables run on the paid multiplayer server; bots stay on GAME_ORIGIN.
const MULTIPLAYER_ORIGIN = "https://graj.gracz.pl";

// Preview actions open a real training game, never an untimed fallback.
export function timedPreviewGameHref(href, game) {
  const url = new URL(href, GAME_ORIGIN);
  url.searchParams.set("quick", "1");
  url.searchParams.set("bot", BOTS[0].id);
  url.searchParams.set("minutes", "7");
  if (game === "szachy") url.searchParams.set("mode", "bot");
  return url.href;
}

export function mountMobileHome(root) {
  // Activate only on the public homepage after the game host has been verified.
  const privateGames =
    root.host?.dataset.privateGames === "1" &&
    (location.origin === "https://gracz.pl" || location.origin === "https://www.gracz.pl");
  function privateGameUrl(game) {
    if (!privateGames) return null;
    switch (game) {
      case "szachy":
        return "https://graj.gracz.pl/gry/szachy/lokalnie/";
      case "warcaby":
        return "https://graj.gracz.pl/gry/warcaby/";
      case "gomoku":
        return "https://graj.gracz.pl/gry/gomoku/boty/";
      default:
        return null;
    }
  }

  (() => {
    const seq = {
      szachy: [
        [52, 36],
        [12, 28],
        [62, 45],
        [1, 18],
        [61, 34],
        [6, 21],
        [57, 42],
        [5, 26],
      ],
      warcaby: [
        [42, 35],
        [19, 26],
        [44, 37],
        [21, 28],
        [35, 21, 28],
        [12, 30, 21],
        [30, 44, 37],
      ],
      gomoku: [
        [82, "white"],
        [158, "black"],
        [111, "white"],
        [159, "black"],
        [83, "white"],
        [142, "black"],
        [115, "white"],
      ],
    };
    const cards = [...root.querySelectorAll(".card")].map((card) => {
      const name = card.dataset.game,
        sel =
          name === "gomoku" ? ".stone" : name === "szachy" ? ".piece" : ".disc",
        cells = [
          ...card.querySelectorAll(name === "gomoku" ? ".gcell" : ".square"),
        ];
      return {
        name,
        sel,
        cells,
        initial: cells.flatMap((c, i) =>
          [...c.querySelectorAll(sel)].map((node) => ({ node, i })),
        ),
        animations: new Map(),
        step: 0,
        active: 1,
        time: [420000, 420000],
        next: 1000,
        faces: [...card.querySelectorAll(".clocks b")],
        caption: card.querySelector(".caption"),
        card,
      };
    });
    let timer = null,
      last = 0,
      paused = false;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)"),
      buttons = [...root.querySelectorAll(".demo-pause-toggle")];
    const layout = matchMedia("(max-width: 680px), (min-width: 560px) and (max-width: 1100px) and (max-height: 600px) and (orientation: landscape) and (pointer: coarse)");
    function stopped() {
      return paused || reduced.matches || document.hidden || !layout.matches ||
        document.documentElement.hasAttribute("data-classic-home");
    }
    function stopPieceAnimation(c, node) {
      const animation = c.animations.get(node);
      if (!animation) return;
      c.animations.delete(node);
      node.removeAttribute("data-demo-moving");
      animation.cancel();
    }
    function reset(c) {
      for (const node of c.animations.keys()) stopPieceAnimation(c, node);
      c.card.querySelectorAll("[data-new]").forEach((node) => node.remove());
      c.initial.forEach(({ node, i }) => c.cells[i].append(node));
      c.step = 0;
      c.active = 1;
      c.time = [420000, 420000];
      c.next = 1200;
    }
    function move(c, animate = true) {
      const s = seq[c.name];
      if (c.step === s.length) {
        reset(c);
        return;
      }
      const [f, t, taken] = s[c.step];
      if (c.name === "gomoku") {
        if (c.cells[f].querySelector(c.sel)) throw Error("Occupied");
        const n = document.createElement("i");
        n.className = "stone" + (t === "white" ? " white" : "");
        n.dataset.new = "1";
        c.cells[f].append(n);
      } else {
        const n = c.cells[f].querySelector(c.sel);
        if (!n || c.cells[t].querySelector(c.sel))
          throw Error("Invalid demo move");
        if (Number.isInteger(taken)) {
          const captured = c.cells[taken].querySelector(c.sel);
          stopPieceAnimation(c, captured);
          captured.remove();
        }
        stopPieceAnimation(c, n);
        const a = animate ? n.getBoundingClientRect() : null;
        c.cells[t].append(n);
        if (a) {
          const b = n.getBoundingClientRect();
          n.setAttribute("data-demo-moving", "");
          const animation = n.animate(
            [
              { transform: `translate(${a.x - b.x}px,${a.y - b.y}px)` },
              { transform: "none" },
            ],
            { duration: 300 },
          );
          c.animations.set(n, animation);
          const cleanup = () => {
            if (c.animations.get(n) !== animation) return;
            c.animations.delete(n);
            n.removeAttribute("data-demo-moving");
          };
          animation.finished.then(cleanup, cleanup);
        }
      }
      c.step++;
      c.active = 1 - c.active;
      c.next = 1500;
    }
    function paint(c) {
      c.faces.forEach((n, i) => {
        const t = Math.ceil(c.time[i] / 1000);
        const display =
          String(Math.floor(t / 60)).padStart(2, "0") +
          ":" +
          String(t % 60).padStart(2, "0");
        if (n.textContent !== display) n.textContent = display;
        n.parentElement.classList.toggle(
          "active",
          i === c.active && !stopped(),
        );
      });
      if (c.card.dataset.step === String(c.step)) return;
      c.caption.textContent =
        "Pokaz partii · " + c.step + "/" + seq[c.name].length;
      c.card.dataset.step = c.step;
    }
    function replayTo(c, n) {
      reset(c);
      for (let i = 0; i < n; i++) move(c, i === n - 1 && !reduced.matches);
      paint(c);
    }
    function schedule() {
      clearInterval(timer);
      last = performance.now();
      if (!stopped())
        timer = setInterval(() => {
          const now = performance.now(),
            dt = Math.min(500, now - last);
          last = now;
          for (const c of cards) {
            c.time[c.active] = Math.max(0, c.time[c.active] - dt);
            c.next -= dt;
            if (c.next <= 0) move(c);
            paint(c);
          }
        }, 200);
      cards.forEach(paint);
    }
    for (const c of cards) {
      const controls = [...c.card.querySelectorAll(".controls button")],
        tools = [...c.card.querySelectorAll(".tools button")],
        tabs = [...c.card.querySelectorAll(".tabs button")],
        chat = c.card.querySelector(".chat"),
        play = c.card.querySelector(".play");
      const openGame = () => location.assign(timedPreviewGameHref(play.href, c.name));
      controls[0].onclick = openGame;
      controls[1].onclick = () => {
        reset(c);
        paint(c);
      };
      const invite = privateGameUrl(c.name);
      if (invite) {
        const friendsLink = c.card.querySelector(".mode a:last-child");
        friendsLink.href = invite;
        friendsLink.referrerPolicy = "no-referrer";
      }
      controls[2].onclick = () =>
        location.assign(invite ?? MULTIPLAYER_ORIGIN + "/panel-gracza/?game=" + c.name + "#stoly");
      controls[3].onclick = () => {
        replayTo(c, Math.max(0, c.step - 1));
      };
      controls[4].onclick = openGame;
      tabs.forEach(
        (tab, i) =>
          (tab.onclick = () => {
            tabs.forEach((t, j) =>
              t.setAttribute("aria-pressed", String(i === j)),
            );
            chat.textContent =
              i === 0
                ? "Pokaz partii — zagraj, aby rozpocząć własną grę."
                : i === 1
                  ? "Ruchy pokazu: " + c.step + "/" + seq[c.name].length
                  : "Pokaz automatyczny. Naciśnij Graj, aby rozpocząć własną grę.";
          }),
      );
      tools.slice(0, 4).forEach((t) => (t.onclick = openGame));
      tools[4].onclick = () => {
        if (matchMedia("(max-width: 800px)").matches) {
          openGame();
          return;
        }
        if (root.fullscreenElement) {
          document.exitFullscreen?.().catch(() => openGame());
        } else if (c.card.requestFullscreen) {
          c.card.requestFullscreen().catch(() => openGame());
        } else openGame();
      };
    }
    buttons.forEach(button => {
      button.onclick = () => {
        paused = !paused;
        for (const control of buttons) {
          const label = paused ? "Wznów pokaz" : "Wstrzymaj pokaz";
          control.setAttribute("aria-pressed", String(paused));
          control.setAttribute("aria-label", label);
          control.title = label;
        }
        schedule();
      };
    });
    document.addEventListener("visibilitychange", schedule);
    reduced.addEventListener("change", schedule);
    layout.addEventListener("change", schedule);
    new MutationObserver(schedule).observe(document.documentElement,
      { attributes: true, attributeFilter: ["data-classic-home"] });
    schedule();
  })();

  (() => {
    const dialog = root.getElementById("quick-sheet"),
      grid = root.getElementById("quick-grid"),
      title = root.getElementById("quick-title"),
      status = root.getElementById("quick-status"),
      actions = root.getElementById("quick-actions"),
      playBot = root.getElementById("quick-play-bot"),
      playPlayer = root.getElementById("quick-play-player");
    const games = {
      szachy: {
        name: "Szachy",
        route: "/gry/szachy/lokalnie/",
        board: "home-board-chess.svg",
      },
      warcaby: {
        name: "Warcaby",
        route: "/gry/warcaby/boty/",
        board: "home-board-checkers.svg",
      },
      gomoku: {
        name: "Gomoku",
        route: "/gry/gomoku/boty/",
        board: "home-board-gomoku.svg",
      },
    };
    const showcase = root.querySelector("[data-landscape-games]");
    const showcaseButtons = new Map();
    const showcaseThumbnails = [];
    const landscape = matchMedia("(min-width: 560px) and (max-width: 1100px) and (max-height: 600px) and (orientation: landscape) and (pointer: coarse)");
    let trigger = null;
    function selectShowcase(game) {
      showcase.closest("main").dataset.landscapeGame = game;
      for (const [id, button] of showcaseButtons) {
        button.setAttribute("aria-pressed", String(id === game));
      }
    }
    for (const [game, { name, board }] of Object.entries(games)) {
      const tile = document.createElement("div");
      const button = document.createElement("button");
      button.type = "button";
      const thumbnail = document.createElement("img");
      showcaseThumbnails.push([thumbnail, "/assets/" + board + "#svgView(viewBox(88,14,184,184))"]);
      thumbnail.alt = "";
      thumbnail.width = 100;
      thumbnail.height = 100;
      const label = document.createElement("strong");
      label.textContent = name;
      button.append(thumbnail, label);
      button.onclick = () => selectShowcase(game);
      showcaseButtons.set(game, button);
      const actionsRow = document.createElement("div");
      actionsRow.className = "landscape-game-actions";
      const botLink = document.createElement("a");
      botLink.href = new URL(games[game].route, GAME_ORIGIN);
      botLink.textContent = "Z botem";
      botLink.setAttribute("aria-label", name + " — graj z botem");
      botLink.onclick = (event) => {
        event.preventDefault();
        trigger = botLink;
        bots(game);
      };
      const friendsLink = root
        .querySelector('.card[data-game="' + game + '"] .mode a:last-child')
        .cloneNode();
      friendsLink.textContent = "Ze znajomymi";
      friendsLink.setAttribute("aria-label", name + " — graj ze znajomymi");
      actionsRow.append(botLink, friendsLink);
      tile.append(button, actionsRow);
      showcase.append(tile);
    }
    // Only the landscape showcase needs these images on entry. The quick
    // start dialog still loads its own previews when opened.
    function loadLandscapeThumbnails() {
      if (!landscape.matches) return;
      for (const [image, src] of showcaseThumbnails) image.src = src;
      landscape.removeEventListener("change", loadLandscapeThumbnails);
    }
    landscape.addEventListener("change", loadLandscapeThumbnails);
    loadLandscapeThumbnails();
    selectShowcase("szachy");
    let last = {};
    try {
      last =
        JSON.parse(localStorage.getItem("gracz-mobile-last") || "{}") || {};
    } catch {}
    let selectedGame = null;
    function card(name, desc, img, fn, selected) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "quick-choice";
      if (selected) b.dataset.last = "true";
      const pic = document.createElement("img");
      pic.src = "/assets/next-mobile-home/" + img;
      pic.alt = "";
      pic.width = 80;
      pic.height = 68;
      pic.loading = "lazy";
      const label = document.createElement("strong");
      label.textContent = name;
      const detail = document.createElement("small");
      detail.textContent = desc;
      b.append(pic, label, detail);
      b.onclick = fn;
      grid.append(b);
    }
    function show() {
      status.textContent = "";
      if (!dialog.open) {
        dialog.showModal();
        dialog.scrollTop = 0;
      }
    }
    function gameUrl(game, bot) {
      const url = new URL(games[game].route, GAME_ORIGIN);
      url.searchParams.set("quick", "1");
      url.searchParams.set("bot", bot);
      if (game === "szachy") url.searchParams.set("mode", "bot");
      return url.href;
    }
    function bots(g) {
      selectShowcase(g);
      dialog.removeAttribute("data-play-mode");
      actions.hidden = true;
      title.textContent = games[g].name + " — wybierz bota";
      grid.replaceChildren();
      BOTS.forEach((b) =>
        card(
          b.name,
          b.level,
          b.img,
          () => {
            if (!navigator.onLine) {
              status.textContent =
                "Brak internetu. Połącz się z siecią i spróbuj ponownie.";
              return;
            }
            last = { ...last, game: g, [g]: b.id };
            try {
              localStorage.setItem("gracz-mobile-last", JSON.stringify(last));
            } catch {}
            status.textContent = "Uruchamianie gry…";
            location.assign(gameUrl(g, b.id));
          },
          last[g] === b.id,
        ),
      );
      show();
    }
    const quickStart = root.querySelector(".quick-start-link");
    playBot.onclick = () => {
      bots(selectedGame);
      grid.querySelector("button").focus();
    };
    playPlayer.onclick = () => {
      if (!Object.hasOwn(games, selectedGame)) return;
      location.assign(
        privateGameUrl(selectedGame) ??
          MULTIPLAYER_ORIGIN + "/panel-gracza/?game=" + selectedGame + "#stoly",
      );
    };
    quickStart.addEventListener("click", (event) => {
      event.preventDefault();
      trigger = quickStart;
      dialog.removeAttribute("data-play-mode");
      selectedGame = null;
      playBot.disabled = playPlayer.disabled = true;
      actions.hidden = false;
      title.textContent = "Wybierz grę";
      grid.replaceChildren();
      for (const [game, { name, board }] of Object.entries(games)) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "quick-choice quick-game";
        button.setAttribute("aria-pressed", "false");
        button.onclick = () => {
          grid
            .querySelector('[aria-pressed="true"]')
            ?.setAttribute("aria-pressed", "false");
          button.setAttribute("aria-pressed", "true");
          selectedGame = game;
          playBot.disabled = playPlayer.disabled = false;
        };
        const thumbnail = document.createElement("img");
        // The original console previews share the same board crop.
        thumbnail.src = "/assets/" + board + "#svgView(viewBox(88,14,184,184))";
        thumbnail.alt = "";
        thumbnail.width = 680;
        thumbnail.height = 426;
        const label = document.createElement("strong");
        label.textContent = name;
        button.append(thumbnail, label);
        grid.append(button);
      }
      show();
    });
    root.querySelectorAll(".card").forEach((c) => {
      c.querySelectorAll(
        ".mode a:first-child,.original-bot-preview",
      ).forEach((a) =>
        a.addEventListener("click", (e) => {
          e.preventDefault();
          trigger = a;
          bots(c.dataset.game);
        }),
      );
    });
    // The green card action selects the game, then asks for the play mode.
    for (const link of root.querySelectorAll(".card .play")) {
      link.setAttribute("aria-haspopup", "dialog");
      link.setAttribute("aria-controls", "quick-sheet");
      link.addEventListener("click", event => {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const game = link.closest(".card").dataset.game;
        if (!Object.hasOwn(games, game)) return;
        event.preventDefault();
        trigger = link;
        selectedGame = game;
        selectShowcase(game);
        dialog.setAttribute("data-play-mode", "");
        title.textContent = games[game].name + " — wybierz tryb gry";
        grid.replaceChildren();
        actions.hidden = false;
        playBot.disabled = playPlayer.disabled = false;
        show();
        playBot.focus({preventScroll:true});
      });
    }
    // Highlight the button under the finger without navigating on a swipe.
    let modeTouch = null, modeHighlight = null;
    const paintMode = button => {
      modeHighlight?.removeAttribute("data-mode-touch");
      modeHighlight = button;
      modeHighlight?.setAttribute("data-mode-touch", "");
    };
    const modeButtonAt = touch => {
      const button = root.elementFromPoint(touch.clientX, touch.clientY)?.closest(".quick-actions button:enabled");
      return button && actions.contains(button) ? button : null;
    };
    const resetModeTouch = () => { paintMode(null); modeTouch = null; };
    actions.addEventListener("touchstart", event => {
      resetModeTouch();
      if (!dialog.hasAttribute("data-play-mode") || event.touches.length !== 1) return;
      const t = event.touches[0], button = modeButtonAt(t);
      modeTouch = {id:t.identifier,x:t.clientX,y:t.clientY,button,moved:false};
      paintMode(button);
    }, {passive:true});
    actions.addEventListener("touchmove", event => {
      if (!modeTouch || event.touches.length !== 1) { resetModeTouch(); return; }
      const t = event.touches[0];
      if (t.identifier !== modeTouch.id) return;
      const button = modeButtonAt(t);
      if (button !== modeTouch.button || Math.hypot(t.clientX-modeTouch.x,t.clientY-modeTouch.y)>8) modeTouch.moved = true;
      paintMode(button);
    }, {passive:true});
    actions.addEventListener("touchend", event => {
      if (modeTouch?.moved && event.cancelable) event.preventDefault();
      resetModeTouch();
    }, {passive:false});
    actions.addEventListener("touchcancel", resetModeTouch, {passive:true});
    dialog.addEventListener("close", resetModeTouch);
    root.getElementById("quick-close").onclick = () => dialog.close();
    dialog.addEventListener("close", () => {
      if (trigger?.getClientRects().length) trigger.focus();
      else if (trigger)
        showcaseButtons
          .get(showcase.closest("main").dataset.landscapeGame)
          ?.focus();
    });
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right)
          dialog.close();
      }
    });
    window.addEventListener("pageshow", (event) => {
      status.textContent = "";
      if (event.persisted && dialog.open) dialog.close();
    });
    const requestedGame = new URLSearchParams(location.search).get("wybierz");
    if (Object.hasOwn(games, requestedGame)) {
      trigger = root.querySelector(
        '.card[data-game="' + requestedGame + '"] .original-bot-preview',
      );
      bots(requestedGame);
    }
  })();

  (() => {
    const controls = [...root.querySelectorAll(".header-tools details")];
    const menu = root.querySelector("#home-menu");
    const menuGrid = menu?.querySelector(".menu-button-grid");
    if (menuGrid) {
      let gesture = null;
      let highlighted = null;
      const paint = (button) => {
        if (button === highlighted) return;
        highlighted?.removeAttribute("data-menu-touch");
        highlighted = button;
        highlighted?.setAttribute("data-menu-touch", "");
      };
      const reset = () => {
        paint(null);
        gesture = null;
      };
      const buttonAt = (touch) => {
        const button = root.elementFromPoint(touch.clientX, touch.clientY)?.closest("a.menu-button");
        return button && menuGrid.contains(button) ? button : null;
      };
      menuGrid.addEventListener("touchstart", (event) => {
        reset();
        if (!menu.open || event.touches.length !== 1) return;
        const touch = event.touches[0];
        const button = buttonAt(touch);
        gesture = { id: touch.identifier, x: touch.clientX, y: touch.clientY, button, moved: false };
        paint(button);
      }, { passive: true });
      menuGrid.addEventListener("touchmove", (event) => {
        if (!gesture || event.touches.length !== 1) {
          reset();
          return;
        }
        const touch = event.touches[0];
        if (touch.identifier !== gesture.id) return;
        const button = buttonAt(touch);
        if (button !== gesture.button || Math.hypot(touch.clientX - gesture.x, touch.clientY - gesture.y) > 8) {
          gesture.moved = true;
        }
        paint(button);
      }, { passive: true });
      menuGrid.addEventListener("touchend", (event) => {
        // Preserve ordinary taps and native scrolling; never follow a link
        // merely because a finger travelled across menu items.
        if (gesture?.moved && event.cancelable) event.preventDefault();
        reset();
      }, { passive: false });
      menuGrid.addEventListener("touchcancel", reset, { passive: true });
      menu.addEventListener("toggle", () => { if (!menu.open) reset(); });
    }
    controls.forEach((detail) => {
      detail.addEventListener("toggle", () => {
        if (!detail.open) return;
        controls.forEach((other) => {
          if (other !== detail) other.open = false;
        });
      });
    });
    // The R3 results dialog is a sibling in this shadow root. Its interactions
    // belong to search, even on the click that closes the dialog.
    const inSearchResults = (event) => event.composedPath().some(
      node => node instanceof Element && node.matches("dialog.mobile-search-results")
    );
    document.addEventListener("click", (event) => {
      controls.forEach((detail) => {
        if (detail.id === "home-search" && inSearchResults(event)) return;
        if (detail.open && !event.composedPath().includes(detail))
          detail.open = false;
      });
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || inSearchResults(event)) return;
      controls.forEach((detail) => {
        if (detail.open) {
          detail.open = false;
          detail.querySelector("summary").focus();
        }
      });
    });
  })();

  root
    .querySelector("[data-mobile-cookie-settings]")
    .addEventListener("click", () => {
      document.querySelector("[data-gcc-settings]")?.click();
    });

  // Move only the preview controls into the dialog; clocks stay with the board.
  const chatDialog = document.createElement("dialog");
  chatDialog.className = "chat-dialog";
  chatDialog.setAttribute("aria-labelledby", "expanded-chat-title");
  chatDialog.innerHTML =
    '<header><h2 id="expanded-chat-title">Konsola gry</h2><button type="button" class="chat-close" aria-label="Zamknij czat">×</button></header><div class="chat-console-slot"></div><form class="chat-compose"><label>Wiadomość<textarea placeholder="Rozpocznij grę, aby korzystać z czatu" disabled></textarea></label><button type="submit" disabled>Wyślij</button></form><p class="chat-demo-note" role="status">To pokaz partii. Rozmowa na żywo wymaga wejścia do gry; czat AI nie jest obecnie aktywny.</p><a class="chat-game-link">Przejdź do gry i czatu</a>';
  root.querySelector(".mobile-document").append(chatDialog);
  const chatSlot = chatDialog.querySelector(".chat-console-slot");
  const chatGameLink = chatDialog.querySelector(".chat-game-link");
  let chatTrigger = null;
  let movedPanel = null;
  let placeholder = null;
  chatDialog
    .querySelector(".chat-close")
    .addEventListener("click", () => chatDialog.close());
  chatDialog
    .querySelector("form")
    .addEventListener("submit", (event) => event.preventDefault());
  chatDialog.addEventListener("close", () => {
    if (movedPanel && placeholder) placeholder.replaceWith(movedPanel);
    movedPanel = null;
    placeholder = null;
    chatTrigger?.focus({ preventScroll: true });
  });
  function showExpandedChat(card, trigger) {
    if (chatDialog.open) return;
    const panel = card.querySelector(".panel");
    const chatTab = panel?.querySelector(".tabs button:first-child");
    const liveLink = panel?.querySelector(".mode a:last-child");
    if (!panel || !chatTab || !liveLink) return;
    chatTab.click();
    chatGameLink.href = liveLink.href;
    chatGameLink.textContent = "Przejdź do modułu gry ze znajomymi";
    chatTrigger = trigger;
    chatDialog.querySelector("h2").textContent =
      "Konsola i czat — " +
      ({ szachy: "Szachy", warcaby: "Warcaby", gomoku: "Gomoku" }[
        card.dataset.game
      ] || "Gra");
    placeholder = document.createComment("game console position");
    panel.replaceWith(placeholder);
    movedPanel = panel;
    chatSlot.append(panel);
    chatDialog.showModal();
  }
  const magnifier =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';
  for (const card of root.querySelectorAll(".card[data-game]")) {
    const tools = card.querySelector(".panel .tools");
    const bot = card.querySelector(".original-bot-preview");
    if (!tools || !bot) continue;
    const createTrigger = (extra, label) => {
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "chat-magnifier " + extra;
      trigger.setAttribute("aria-label", "Powiększ czat");
      trigger.setAttribute("aria-haspopup", "dialog");
      trigger.title = "Powiększ czat";
      trigger.innerHTML = magnifier + (label ? "<span>Czat</span>" : "");
      trigger.addEventListener("click", () => showExpandedChat(card, trigger));
      return trigger;
    };
    // Insert after the original controls have acquired their handlers.
    tools.insertBefore(
      createTrigger("panel-chat-magnifier", true),
      tools.lastElementChild,
    );
    bot.after(createTrigger("bot-chat-magnifier", false));
  }
}

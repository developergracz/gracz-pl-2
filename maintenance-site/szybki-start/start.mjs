import { findBot } from "../assets/next-mobile-home/bot-catalog.mjs";

const host = document.querySelector("#start");
let root = host.shadowRoot;
if (!root) {
  // Browsers without declarative shadow DOM keep the markup in a template.
  const template = host.querySelector("template");
  root = host.attachShadow({ mode: "open" });
  root.append(template.content);
  template.remove();
}
const picker = root.getElementById("wybor");
const more = root.getElementById("more");
let last;
try {
  last = JSON.parse(localStorage.getItem("gracz-mobile-last"));
} catch { /* Storage is optional for guests. */ }

for (const game of root.querySelectorAll(".games section")) {
  const preferred = findBot(last?.[game.id]);
  if (preferred) {
    const link = game.querySelector("[data-bot]");
    const url = new URL(link.href);
    url.searchParams.set("bot", preferred.id);
    link.href = url.href;
  }
  const row = game.cloneNode(true);
  row.removeAttribute("id");
  picker.querySelector("form").before(row);
}
root.querySelector(".quick-start-link").onclick = event => {
  event.preventDefault();
  picker.showModal();
};
root.querySelector(".start-tabs button").onclick = () => more.showModal();
for (const dialog of [more, picker]) {
  dialog.onclick = event => {
    if (event.target === dialog) dialog.close();
  };
}

const options = root.getElementById("options");
const menu = root.getElementById("player-menu");
const mail = root.getElementById("mail");
function toggleMenu(open) {
  menu.hidden = !open;
  options.setAttribute("aria-expanded", String(open));
}
options.onclick = () => toggleMenu(menu.hidden);
function dismissOutside(event) {
  const path = event.composedPath();
  if (!menu.hidden && !path.includes(menu) && !path.includes(options)) toggleMenu(false);
}
document.addEventListener("click", dismissOutside);
document.addEventListener("focusin", dismissOutside);
menu.onclick = () => toggleMenu(false);
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !menu.hidden) {
    toggleMenu(false);
    options.focus();
  }
});
// Guest mode has no inbox. Only display a badge after an explicit unread count.
window.addEventListener("gracz:unread-messages", ({ detail }) => {
  const unread = Number.isSafeInteger(detail) && detail > 0;
  mail.querySelector("span").hidden = !unread;
  mail.setAttribute("aria-label", unread ? "Wiadomości – nieprzeczytane" : "Wiadomości");
});

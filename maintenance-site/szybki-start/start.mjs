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
if (new URLSearchParams(location.search).get("podglad") === "1") {
  root.querySelector("aside").hidden = false;
}

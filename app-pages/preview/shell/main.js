import { start } from "./pages/pages.js";

const get = (id) => document.getElementById(id);
const sections = [...get("pages").children];
const groups = [...document.querySelectorAll(".tabs")];
if (window.__TAURI__.window.getCurrentWindow().label === "focus") document.body.className = "game";
const pages = await start(get("planner"), get("characters"), get("achievements"), get("endgame"),
  get("audit"), () => open("account", "characters"));
const { invoke } = window.__TAURI__.core;
const { view } = await invoke("view");
pages.see(view);
await window.__TAURI__.event.listen("changed", ({ payload }) => pages.see(payload));
function open(section, page) {
  for (const button of sections) button.setAttribute("aria-current", button.value === section);
  for (const group of groups) {
    group.hidden = group.dataset.section !== section;
    for (const tab of group.children) tab.setAttribute("aria-current", tab.value === page ? "page" : "false");
  }
  const shown = get(page) ?? get(section);
  for (const main of document.querySelectorAll("main")) main.hidden = main !== shown;
  pages.look(shown.id, page);
}
for (const { value } of sections) {
  const first = groups.find((group) => group.dataset.section === value)?.firstElementChild;
  document.querySelector(`#pages [value=${value}]`).onclick = () => open(value, first?.value ?? value);
}
for (const group of groups) for (const tab of group.children) tab.onclick = () => open(group.dataset.section, tab.value);
open("planner", "planner");
await invoke("tracking", { selection: null });

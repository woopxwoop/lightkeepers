import { start } from "./pages/pages.js";

const tabs = [...document.getElementById("pages").children];
const get = (id) => document.getElementById(id);
const pages = await start(get("planner"), get("characters"), get("achievements"), get("endgame"));
const { invoke } = window.__TAURI__.core;
const { view } = await invoke("view");
pages.see(view);
for (const tab of tabs) tab.onclick = () => {
  for (const other of tabs) {
    other.setAttribute("aria-pressed", other === tab);
    get(other.value).hidden = other !== tab;
  }
  pages.look(tab.value);
};
tabs[0].click();
await invoke("tracking", { selection: null });

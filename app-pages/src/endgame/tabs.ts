/** The endgame pages. The window's header has a tab for each. */
export const TAB_NAMES = {
  abyss: { label: "Abyss", title: "Spiral Abyss" },
  stygian: { label: "Stygian", title: "Stygian Onslaught" },
  theater: { label: "Theater", title: "Imaginarium Theater" },
};
export type EndgameTab = keyof typeof TAB_NAMES;

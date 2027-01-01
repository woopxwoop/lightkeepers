import { error } from "@sveltejs/kit";
import { pullHistoryShown } from "#lib/ui/nav-links.js";

export function load() {
  if (!pullHistoryShown) error(404, "Not found");

  return {
    seo: {
      title: "Pull history — Lightkeepers",
      description:
        "Import your Genshin Impact wish history to see your pity and past 5★ pulls on every banner.",
    },
  };
}

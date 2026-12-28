import { dev } from "$app/env";
import { error } from "@sveltejs/kit";

/** Dev only for now. The nav link and `/history` have the same check. */
export function load() {
  if (!dev) error(404, "Not found");

  return {
    seo: {
      title: "Pull history — Lightkeepers",
      description:
        "Import your Genshin Impact wish history to see your pity and past 5★ pulls on every banner.",
    },
  };
}

import { dev } from "$app/env";
import { error } from "@sveltejs/kit";

/** Dev only until the companion app, which fills this page, is released. */
export function load() {
  if (!dev) error(404, "Not found");

  return {
    seo: {
      title: "Achievements — Lightkeepers",
      description:
        "Your Genshin Impact achievements: what's done, what's close and the Primogems left.",
    },
  };
}

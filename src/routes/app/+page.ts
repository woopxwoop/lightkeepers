import { dev } from "$app/env";
import { error } from "@sveltejs/kit";

/** Dev only until the desktop app is released. */
export function load() {
  if (!dev) error(404, "Not found");

  return {
    seo: {
      title: "Desktop App — Lightkeepers",
      description:
        "Lightkeepers for Windows: your Genshin Impact account synced when you log in, and materials counted while you play.",
    },
  };
}

import { redirect } from "@sveltejs/kit";
import { settingsPath } from "#lib/ui/nav-links.js";

export function load() {
  redirect(308, `${settingsPath}#display`);
}

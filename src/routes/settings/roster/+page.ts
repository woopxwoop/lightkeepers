import { redirect } from "@sveltejs/kit";
import { rosterPath } from "#lib/ui/nav-links.js";

/** The roster moved to the Characters page (edit mode). */
export function load() {
  redirect(308, rosterPath);
}

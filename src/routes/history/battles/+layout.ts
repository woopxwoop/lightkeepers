import { dev } from "$app/env";
import { error } from "@sveltejs/kit";

/** Every Battles page is dev only for now, like the rest of History. */
export function load() {
  if (!dev) error(404, "Not found");
}

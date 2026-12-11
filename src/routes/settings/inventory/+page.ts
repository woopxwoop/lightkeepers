import { redirect } from "@sveltejs/kit";
import { inventoryPath } from "#lib/ui/nav-links.js";

/** Inventory moved out of Settings (ADR-0017). */
export function load() {
  redirect(308, inventoryPath);
}

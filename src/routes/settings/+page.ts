import { redirect } from "@sveltejs/kit";
import { inventoryPath, rosterPath } from "#lib/ui/nav-links.js";

/** Roster and inventory are not settings; old tab links follow them. */
export function load({ url }) {
  const tab = url.searchParams.get("tab");
  if (tab === "roster") redirect(308, rosterPath);
  if (tab === "inventory") redirect(308, inventoryPath);
}

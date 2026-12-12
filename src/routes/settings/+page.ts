import { redirect } from "@sveltejs/kit";
import {
  inventoryPath,
  rosterPath,
  settingsLinks,
  settingsPath,
} from "#lib/ui/nav-links.js";

/** Old `?tab=` links: settings tabs are now sections, the rest moved away. */
export function load({ url }) {
  const tab = url.searchParams.get("tab");
  if (tab === "roster") redirect(308, rosterPath);
  if (tab === "inventory") redirect(308, inventoryPath);
  if (tab !== null) {
    const section = settingsLinks.find((link) => link.id === tab);
    redirect(308, section?.path ?? settingsPath);
  }
  return {
    seo: {
      title: "Settings — Lightkeepers",
      description: "Sign-in, sync, GOOD import and display settings.",
    },
  };
}

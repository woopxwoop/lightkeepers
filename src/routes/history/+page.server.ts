import { redirect } from "@sveltejs/kit";
import { historyLinks } from "#lib/ui/nav-links.js";
import type { PageServerLoad } from "./$types";

/** History opens on its first page. Temporary, as that page may change. */
export const load: PageServerLoad = async () => {
  redirect(307, historyLinks[0].path);
};

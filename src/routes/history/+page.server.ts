import { dev } from "$app/env";
import { error, redirect } from "@sveltejs/kit";
import { resolve } from "$app/paths";
import type { PageServerLoad } from "./$types";

/**
 * History opens on its first page. Temporary, as that page may change. Dev only
 * for now, like that page.
 */
export const load: PageServerLoad = async () => {
  if (!dev) error(404, "Not found");

  redirect(307, resolve("history/pulls"));
};

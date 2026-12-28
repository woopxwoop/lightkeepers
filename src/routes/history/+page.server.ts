import { redirect } from "@sveltejs/kit";
import { resolve } from "$app/paths";
import type { PageServerLoad } from "./$types";

/** History opens on its first page. Temporary, as that page may change. */
export const load: PageServerLoad = async () => {
  redirect(307, resolve("history/pulls"));
};

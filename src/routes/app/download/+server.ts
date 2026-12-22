/**
 * GET /app/download
 *
 * Sends the browser to the newest installer, so the page's button never needs
 * a new link. Dev only until the desktop app is released, like its page.
 */
import { dev } from "$app/env";
import { error, redirect } from "@sveltejs/kit";
import { RELEASES_PAGE, latestInstaller } from "#lib/server/app-release.js";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async () => {
  if (!dev) error(404, "Not found");

  const url = await latestInstaller().catch((err: unknown) => {
    console.error("[app/download]", err);
    return RELEASES_PAGE;
  });
  redirect(302, url, { external: ["https://github.com"] });
};

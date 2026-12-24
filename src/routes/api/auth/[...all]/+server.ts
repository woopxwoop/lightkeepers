import { getAuth } from "#lib/server/auth.js";
import { isPlaywrightE2e } from "#lib/server/e2e.js";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ request, params }) => {
  // Playwright runs without a database. Answer as Better Auth does when signed
  // out; tests that need a user mock this route in the browser.
  if (isPlaywrightE2e() && params.all === "get-session") {
    return Response.json(null);
  }
  return getAuth().handler(request);
};
export const POST: RequestHandler = ({ request }) => getAuth().handler(request);

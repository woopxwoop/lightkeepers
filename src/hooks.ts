import { dev } from "$app/env";
import type { Reroute } from "@sveltejs/kit/hooks";

// The Node adapter serves current assets first. Kit rejects every remaining
// /_app request before handle runs unless we reroute it outside that prefix.
export const reroute: Reroute = ({ url }) => {
  if (!dev && url.pathname.startsWith("/_app/immutable/"))
    return "/retired-asset";
};

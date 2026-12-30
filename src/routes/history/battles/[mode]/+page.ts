import { error } from "@sveltejs/kit";
import { BATTLE_MODES, MODE_NAMES } from "#lib/boards/battle-history.js";
import type { PageLoad } from "./$types";

export const load: PageLoad = ({ params }) => {
  const mode = BATTLE_MODES.find((known) => known === params.mode);
  if (!mode) error(404, "Not found");
  const name = MODE_NAMES[mode];
  return {
    mode,
    seo: {
      title: `${name} history — Lightkeepers`,
      description: `Every ${name} season you have saved, with your teams and times.`,
    },
  };
};

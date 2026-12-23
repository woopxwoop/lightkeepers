import { readFile, writeFile } from "node:fs/promises";

import {
  battleChronicleModes,
  decodeBattleChronicle,
} from "#lib/boards/battle-chronicle.js";

const [modeArg, input, output, ...extra] = process.argv.slice(2);
const mode = battleChronicleModes.find((item) => item === modeArg);

if (!mode || !input || !output || extra.length > 0) {
  console.error(
    "Usage: pnpm exec tsx decode-battle-chronicle.ts <abyss|theater|stygian> <input.json> <output.json>",
  );
  process.exitCode = 1;
} else {
  try {
    const text = await readFile(input, "utf8");
    let response: unknown;
    try {
      response = JSON.parse(text.trim());
    } catch {
      throw new Error("Input must be a Battle Chronicle JSON response body.");
    }
    const decoded = decodeBattleChronicle(mode, response);
    await writeFile(output, `${JSON.stringify(decoded, null, 2)}\n`, {
      flag: "wx",
    });
  } catch (error) {
    console.error(
      error instanceof Error
        ? error.message
        : "Could not decode Battle Chronicle response.",
    );
    process.exitCode = 1;
  }
}

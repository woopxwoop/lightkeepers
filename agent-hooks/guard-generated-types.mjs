// Before a file edit: refuse hand edits to the generated database types.
import { editedPaths, isGeneratedTypes, readPayload } from "./lib.mjs";

if (editedPaths(readPayload()).some(isGeneratedTypes)) {
  console.error(
    "src/lib/types/database.types.ts is generated. Do not edit it or run " +
      "`pnpm update-types`. Model the shape in definitions.ts or a narrow " +
      "local type, and tell the owner that types need regenerating.",
  );
  process.exit(2);
}

// Before a file edit: refuse hand edits to the generated database types.
import { isGeneratedTypes, readPayload, repoPath } from "./lib.mjs";

if (isGeneratedTypes(repoPath(readPayload().tool_input?.file_path))) {
  console.error(
    "src/lib/types/database.types.ts is generated. Do not edit it or run " +
      "`pnpm update-types`. Model the shape in definitions.ts or a narrow " +
      "local type, and tell the owner that types need regenerating.",
  );
  process.exit(2);
}

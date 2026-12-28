import assert from "node:assert/strict";
import { it } from "node:test";
import { isHttpError } from "@sveltejs/kit";
import {
  requireMaterialsRemoval,
  requireMaterialsRestore,
  requireOwnedMaterials,
} from "./materials.ts";

const refused = (work: () => unknown) =>
  assert.throws(work, (err) => isHttpError(err, 400));

it("takes only material IDs with whole amounts", () => {
  const good = { "202": 4_294_967_295, "104301": 0 };
  assert.deepEqual(requireOwnedMaterials(good), good);
  for (const bad of [
    null,
    [],
    {},
    "202",
    { "202": -1 },
    { "202": 1.5 },
    { "202": "5" },
    { "202": 4_294_967_296 },
    { Mora: 5 },
    { "0202": 5 },
    Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [i + 1, 1])),
  ])
    refused(() => requireOwnedMaterials(bad));
});

it("takes a removal or an Undo with a real date", () => {
  const undo = { account: "a", materials: { "202": 1 } };
  const updatedAt = "2026-01-01T00:00:00.000Z";
  assert.deepEqual(requireMaterialsRestore({ ...undo, updatedAt }), {
    ...undo,
    updatedAt,
  });
  assert.deepEqual(requireMaterialsRemoval({ account: "a", updatedAt }), {
    account: "a",
    updatedAt,
  });
  for (const bad of [undefined, null, 5, "soon", ""]) {
    refused(() => requireMaterialsRestore({ ...undo, updatedAt: bad }));
    refused(() => requireMaterialsRemoval({ account: "a", updatedAt: bad }));
  }
  refused(() => requireMaterialsRestore({ ...undo, updatedAt, extra: 1 }));
});

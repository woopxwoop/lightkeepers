/**
 * Rule: what is saved is exactly the sent amounts of materials on the list, and
 * a listed material the app left out stays unknown.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { isHttpError } from "@sveltejs/kit";
import { prng } from "#lib/testing/prng.js";
import { syncMaterials } from "./sync-materials.ts";
import { requireSyncedMaterials } from "./validation/materials.ts";

const read = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../docs/${name}`, import.meta.url), "utf8"),
  );
const catalogOf = (names: Record<string, string>) => ({
  materials: Object.fromEntries(
    Object.entries(names).map(([id, name]) => [
      id,
      { id: Number(id), name, icon: "UI_ItemIcon", rankLevel: 1 },
    ]),
  ),
});

it("takes the documented upload for the documented list", () => {
  const list = read("sync-materials.list.example.json");
  const upload = read("sync-materials.example.json");
  const catalog = catalogOf(
    Object.fromEntries(
      list.materials.map((m: { id: string; name: string }) => [m.id, m.name]),
    ),
  );
  assert.deepEqual(syncMaterials(catalog), list);
  assert.deepEqual(
    requireSyncedMaterials(upload.materials, catalog),
    upload.materials,
  );
  // The example leaves one out, to show what that means.
  assert.ok(list.materials.length > Object.keys(upload.materials).length);
});

it("keeps listed materials as sent and nothing else", () => {
  let refused = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const rng = prng(seed);
    const listed: string[] = [];
    const sent: Record<string, number> = {};
    const expected: Record<string, number> = {};
    let any = false;
    for (let id = 1; id <= 12; id++) {
      const known = rng.int(2) === 0;
      if (known) listed.push(String(id));
      if (rng.int(2)) continue;
      const amount = rng.int(3);
      sent[id] = amount;
      if (known) expected[id] = amount;
      if (known && amount) any = true;
    }
    const catalog = catalogOf(Object.fromEntries(listed.map((id) => [id, id])));
    const work = () => requireSyncedMaterials(sent, catalog);
    if (any) assert.deepEqual(work(), expected, `seed ${seed}`);
    else {
      refused++;
      assert.throws(work, (err) => isHttpError(err, 400), `seed ${seed}`);
    }
  }
  assert.ok(refused > 0 && refused < 250);
});

it("refuses the whole upload for one bad amount", () => {
  const catalog = catalogOf({ "202": "Mora" });
  for (const bad of [
    undefined,
    [],
    { "202": 5, "104301": -1 },
    { "202": 5, "104301": 1.5 },
    { "202": 5, "104301": "3" },
    { "202": 5, Mora: 5 },
  ])
    assert.throws(
      () => requireSyncedMaterials(bad, catalog),
      (err) => isHttpError(err, 400),
    );
});

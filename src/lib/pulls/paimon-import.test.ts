import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { paimonFile, zip, type PaimonRow } from "../testing/paimon-file.ts";
import { withMadeUpIds } from "./made-up-id.ts";
import type { ItemLookup } from "./uigf-import.ts";
import { readWishFile } from "./wish-file.ts";

const ITEMS: Record<string, { itemId: string; rank: number }> = {
  "Amos' Bow": { itemId: "15502", rank: 5 },
  Slingshot: { itemId: "15304", rank: 3 },
};
const lookup: ItemLookup = ({ name }) => ITEMS[name];
const TIME = "2026-01-02 03:04:05";
const row = (over: Partial<PaimonRow> = {}): PaimonRow => ({
  name: "Slingshot",
  time: TIME,
  rank: 3,
  ...over,
});
const read = (bytes: Buffer, size = bytes.length) =>
  readWishFile(
    { size, arrayBuffer: async () => new Uint8Array(bytes).buffer },
    lookup,
  );
async function refuses(bytes: Buffer, why: RegExp) {
  const result = await read(bytes);
  assert.ok(!result.ok);
  assert.match(result.message, why);
}
const character = (...rows: PaimonRow[]) =>
  paimonFile({ "Character Event": rows });

describe("a paimon.moe file", () => {
  it("gives every pull, with its banner and a made-up ID", async () => {
    const result = await read(
      paimonFile({
        "Character Event": [row(), row(), row({ time: "2026-01-02 03:05:00" })],
        "Weapon Event": [row({ name: "Amos' Bow", rank: 5 })],
        Standard: [],
        "Beginners' Wish": [row({ name: "New & <Item>", rank: 4 })],
        "Chronicled Wish": [row()],
      }),
    );
    assert.ok(result.ok && "pulls" in result);
    const pull = (banner: "100" | "301" | "302" | "500", over = {}) => ({
      id: "",
      banner,
      itemId: "15304",
      rank: 3 as const,
      time: TIME,
      ...over,
    });
    assert.deepEqual(
      result.pulls,
      withMadeUpIds([
        pull("301"),
        pull("301"),
        pull("301", { time: "2026-01-02 03:05:00" }),
        pull("302", { itemId: "15502", rank: 5 }),
        pull("100", { itemId: "", rank: 4 }),
        pull("500"),
      ]),
    );
    assert.equal(new Set(result.pulls.map((p) => p.id)).size, 6);
  });

  it("takes rolls that start over with a new banner", async () => {
    const file = character(row(), row(), row({ roll: 1 }), row({ roll: 2 }));
    assert.equal((await read(file)).ok, true);
  });

  it("refuses a file that was changed", async () => {
    await refuses(character(row(), row({ roll: 3 })), /was changed/);
    await refuses(character(row({ roll: 2 })), /was changed/);
    await refuses(character(row({ time: "46024.1" })), /was changed/);
    await refuses(character(row({ rank: 5 })), /was changed/);
    await refuses(character(row({ name: "New", rank: 2 })), /was changed/);
    const earlier = row({ time: "2026-01-01 00:00:00" });
    await refuses(character(row(), earlier), /was changed/);
  });

  it("refuses items paimon.moe didn't know, which it calls 3-stars", async () => {
    await refuses(character(row({ name: "Unknown" })), /unknown items/);
  });

  it("refuses other files", async () => {
    await refuses(paimonFile({ Budget: [row()] }), /isn't a paimon.moe file/);
    await refuses(character(), /no Genshin pulls/);
    await refuses(zip({ "a.txt": "hello" }), /Could not read/);
    await refuses(Buffer.from("PK and then nothing"), /Could not read/);
    await refuses(character(row()).subarray(0, 300), /Could not read/);
  });

  it("refuses a file that lacks a sheet it lists", async () => {
    const whole = paimonFile({
      "Character Event": [row()],
      "Weapon Event": [row()],
    });
    // Rename the second sheet's file, in both places the zip names it.
    const broken = Buffer.from(
      whole
        .toString("latin1")
        .replaceAll("xl/worksheets/sheet2.xml", "xl/worksheets/sheetX.xml"),
      "latin1",
    );
    assert.equal((await read(whole)).ok, true);
    await refuses(broken, /Could not read/);
  });

  it("refuses rows that never end without hanging", async () => {
    const sheet = (xml: string) =>
      zip({
        "xl/workbook.xml": `<workbook><sheet name="Character Event" r:id="a"/></workbook>`,
        "xl/_rels/workbook.xml.rels": `<Relationship Id="a" Target="s.xml"/>`,
        "xl/s.xml": xml,
      });
    const start = performance.now();
    for (const xml of [
      "<row>".repeat(200_000),
      "<row ".repeat(200_000),
      `<row>${"<c r='A1'>".repeat(200_000)}</row>`,
    ]) {
      await refuses(sheet(xml), /Could not read/);
    }
    assert.ok(performance.now() - start < 2_000);
  });

  it("refuses a small file that unzips to a huge one", async () => {
    const huge = zip({ "xl/workbook.xml": " ".repeat(61 * 1024 * 1024) });
    assert.ok(huge.length < 100_000);
    await refuses(huge, /Could not read/);
  });
});

describe("readWishFile", () => {
  it("refuses a huge file without reading it", async () => {
    const result = await readWishFile(
      {
        size: 10 * 1024 * 1024 + 1,
        arrayBuffer: () => assert.fail("read the file"),
      },
      lookup,
    );
    assert.ok(!result.ok);
    assert.match(result.message, /too large/);
  });

  it("says so when the file can't be read", async () => {
    const result = await readWishFile(
      { size: 1, arrayBuffer: () => Promise.reject(new Error("gone")) },
      lookup,
    );
    assert.deepEqual(result, {
      ok: false,
      message: "Could not read this file.",
    });
  });
});

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { prng } from "#lib/testing/prng.js";
import {
  findNewCodes,
  newCodesLabel,
  readKnownCodes,
  rememberCodes,
  summarizeNewCodes,
} from "./codes-seen.ts";
import {
  NO_CODES,
  type CodesFile,
  type RedemptionCode,
} from "./redemption-codes.ts";

const HOUR = 3_600_000;
const NOW = Date.parse("2027-01-01T18:00:00Z");

const claim = (
  code: string,
  ids: number[] | null = [202],
  rest: Partial<RedemptionCode> = {},
): RedemptionCode => ({
  codes: [code],
  region: "global",
  rewards:
    ids?.map((id) => ({
      id,
      name: `${id}`,
      icon: `UI_ItemIcon_${id}`,
      count: 1,
    })) ?? null,
  endsAt: null,
  ...rest,
});
const fileOf = (codes: RedemptionCode[], now = NOW): CodesFile => ({
  format: 1,
  updatedAt: new Date(now).toISOString(),
  codes,
});

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    },
  });
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "localStorage");
});

describe("new codes", () => {
  /**
   * Rule: a claim is new exactly when it works now and none of its codes
   * worked at the first good check or at any opening since.
   */
  it("matches a plain diary of what the player was shown", () => {
    let marked = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const { next, int } = prng(seed);
      store.clear();
      /** Null until the first good file. */
      let diary: Set<string> | null = null;
      for (let visit = 0; visit < 8; visit++) {
        const now = NOW + visit * HOUR;
        const age = [0, 0, 0, 50, null][int(5)];
        const codes: RedemptionCode[] = [];
        for (let i = 0; i < 6; i++) {
          if (next() < 0.5) continue;
          codes.push(
            claim(`C${i}`, [202], {
              codes: next() < 0.3 ? [`C${i}`, `D${i}`] : [`C${i}`],
              endsAt:
                next() < 0.5
                  ? null
                  : new Date(now + (int(4) - 2) * HOUR).toISOString(),
            }),
          );
        }
        const file: CodesFile = {
          format: 1,
          updatedAt:
            age === null ? null : new Date(now - age * HOUR).toISOString(),
          codes,
        };
        const good = age === 0;
        const working = good
          ? codes.filter((c) => !c.endsAt || Date.parse(c.endsAt) > now)
          : [];

        const expected: RedemptionCode[] = [];
        for (const c of working)
          if (diary && !c.codes.some((code) => diary!.has(code)))
            expected.push(c);
        const known = readKnownCodes();
        assert.deepEqual(
          findNewCodes(file, now, known),
          expected,
          `seed ${seed}, visit ${visit}`,
        );
        marked += expected.length;

        // The first visit remembers by itself, later ones when opened.
        if (known === null || next() < 0.4) {
          rememberCodes(file, now);
          if (good) {
            diary ??= new Set();
            for (const c of working) c.codes.forEach((x) => diary!.add(x));
          }
        }
      }
    }
    assert.ok(marked > 2000, `only ${marked} new codes`);
  });

  it("an empty or old file doesn't count as a first visit", () => {
    rememberCodes(NO_CODES, NOW);
    rememberCodes(fileOf([claim("OLD")], NOW - 48 * HOUR), NOW);
    assert.equal(readKnownCodes(), null);
    rememberCodes(fileOf([]), NOW);
    assert.deepEqual(readKnownCodes(), []);
  });

  it("marks nothing when storage is blocked or damaged", () => {
    store.set("knownRedemptionCodes", '{"a":1}');
    assert.equal(readKnownCodes(), null);
    store.set("knownRedemptionCodes", "[");
    assert.equal(readKnownCodes(), null);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    rememberCodes(fileOf([claim("A")]), NOW);
    assert.equal(readKnownCodes(), null);
  });
});

describe("summarizeNewCodes", () => {
  it("promises Primogems only for a known reward everyone can claim", () => {
    const primogems = (...codes: RedemptionCode[]) =>
      summarizeNewCodes(codes)?.primogems;
    assert.equal(summarizeNewCodes([]), null);
    assert.equal(primogems(claim("A", [202, 201])), true);
    assert.equal(primogems(claim("A", [202])), false);
    assert.equal(primogems(claim("A", null)), false);
    assert.equal(primogems(claim("A", [201], { region: "asia" })), false);
    assert.deepEqual(
      summarizeNewCodes([claim("A", null), claim("B", [201]), claim("C")]),
      { count: 3, primogems: true },
    );
  });

  it("is said in the button's label", () => {
    const label = (count: number, primogems: boolean) =>
      newCodesLabel("Codes", { count, primogems });
    assert.equal(newCodesLabel("Codes", null), "Codes");
    assert.equal(label(1, false), "Codes, new code");
    assert.equal(label(1, true), "Codes, new code, Primogems included");
    assert.equal(label(3, true), "Codes, 3 new codes, Primogems included");
  });
});

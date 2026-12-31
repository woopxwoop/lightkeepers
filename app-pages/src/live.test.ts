import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fromSite,
  matching,
  sections,
  serverOffset,
  toSite,
  type Choice,
  type Group,
} from "./live.ts";
import { random } from "./random.ts";

const DAYS = ["Mon", "Tue", "Wed"];
const KINDS = ["domain", "weekly", "boss", "enemy", "other", "exp", "something new"];

test("every group shows once in site order, with open domains first", () => {
  const labels = [
    "Domains", "Weekly bosses", "World bosses", "Enemies", "Specialties and gems", "Mora and EXP",
  ];
  for (let seed = 0; seed < 1000; seed++) {
    const pick = random(seed);
    const groups = Array.from({ length: pick(12) }, (_, i): Group => {
      const kind = KINDS[pick(KINDS.length)]!;
      return {
        kind,
        name: `G${i}`,
        days: kind === "domain" && pick(4) ? DAYS.filter(() => pick(2)) : null,
        rows: [{ id: `material/${i}`, name: `M${i}`, icon: "", held: 0, needed: 1 }],
      };
    });
    const today = DAYS[pick(DAYS.length)]!;
    const shown = sections(groups, today);
    const expected = groups.map(({ kind }) => labels[KINDS.indexOf(kind)] ?? "Specialties and gems");
    assert.deepEqual(
      shown.map(({ title }) => title),
      labels.filter((label) => expected.includes(label)),
      `seed ${seed}`,
    );
    for (const { title, cards } of shown) {
      for (const card of cards) {
        const index = groups.findIndex(({ name }) => name === card.title);
        assert.equal(title, expected[index], `seed ${seed}`);
      }
    }
    const names = shown.flatMap(({ cards }) => cards.map(({ title }) => title));
    assert.deepEqual(names.sort(), groups.map(({ name }) => name).sort(), `seed ${seed}`);
    const domains = shown.find(({ title }) => title === "Domains")?.cards ?? [];
    const open = domains.map(({ title }) => {
      const days = groups.find(({ name }) => name === title)!.days;
      return !days || days.includes(today);
    });
    assert.deepEqual(open, open.toSorted((a, b) => Number(b) - Number(a)), `seed ${seed}`);
    for (const [i, card] of domains.entries()) assert.equal(card.open, open[i], `seed ${seed}`);
  }
});

test("a card has a portrait only from the site's own host", () => {
  const art = (icon?: string | null) =>
    sections([{ kind: "boss", name: "Oceanid", icon, days: null, rows: [] }], "Mon")[0]!.cards[0]!.art;
  const url = "https://api.lightkeepers.moe/genshin/ui/UI_MonsterIcon_Oceanid.webp";
  assert.equal(art(url), url);
  for (const icon of [undefined, null, "", "https://example.com/a.webp", "https://api.lightkeepers.moe.example.com/a.webp"])
    assert.equal(art(icon), null);
});

test("the server comes from the UID, including ten-digit ones", () => {
  assert.equal(serverOffset(600000001), -5);
  assert.equal(serverOffset(700000001), 1);
  for (const uid of [800000001, 900000001, 1800000001]) assert.equal(serverOffset(uid), 8);
});

test("levels go to the site as they came", () => {
  for (const levels of [
    { level: 80, ascension: 6, talents: { normal: 1, skill: 9, burst: 10 } },
    { level: 70, ascension: 4 },
  ])
    assert.deepEqual(toSite(fromSite(levels)), levels);
  // What the app passes on for a weapon.
  assert.deepEqual(toSite(fromSite({ level: 70, ascension: 4, talents: null })), {
    level: 70,
    ascension: 4,
  });
});

test("a search finds names by any of their words, accents or not", () => {
  const choices = ["Hu Tao", "Staff of Homa", "Kamisato Ayaka", "Wolf's Gravestone", "Lumi\u00e8re"].map(
    (name): Choice => ({ kind: "", item: name, name, owned: true, icon: null }),
  );
  const names = (search: string) => matching(choices, search).map(({ name }) => name);
  assert.equal(names("").length, 5);
  assert.deepEqual(names("tao hu"), ["Hu Tao"]);
  assert.deepEqual(names(" HOMA "), ["Staff of Homa"]);
  assert.deepEqual(names("wolfs"), ["Wolf's Gravestone"]);
  assert.deepEqual(names("lumiere"), ["Lumi\u00e8re"]);
  assert.deepEqual(names("zzz"), []);
});

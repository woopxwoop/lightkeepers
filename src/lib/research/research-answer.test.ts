import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  citationShortLabel,
  citeDisplayNumbers,
  citeSupsHtml,
  citeTokens,
  entityHref,
  indexResearchEntities,
  isSafeCiteId,
  rankItemsBlob,
  resolveGearEntity,
  orderCitationsForDisplay,
  renderEntityChip,
  renderResearchAnswer,
  renderResearchInline,
  safeExternalHref,
} from "./research-answer.ts";
import type { ResearchCitation, ResearchEntity } from "./research-types.ts";

const xqC6: ResearchEntity = {
  key: "c:Xingqiu:6",
  type: "constellation",
  label: "Xingqiu C6",
  name_id: "Xingqiu",
  index: 6,
  kit_ref: "T256",
  icon: "UI_Talent_S_Xingqiu_04",
  description: "Energy related.",
};

const homa: ResearchEntity = {
  key: "weapon:StaffOfHoma",
  type: "weapon",
  label: "Staff of Homa",
  weapon_key: "StaffOfHoma",
  icon: "UI_EquipIcon_Pole_Homa",
};

const cite2297: ResearchCitation = {
  id: 2297,
  title: "Hu Tao Guide",
  url: "https://keqingmains.com/hu-tao/",
  source_tier: "guide",
  publisher: "KeqingMains",
  heading_path: "FAQ > C1",
  quote: "C0 with R1 Homa has a similar damage ceiling…",
};

describe("research answer embeddings", () => {
  it("entityHref deep-links kit refs", () => {
    assert.equal(entityHref(xqC6), "/characters?c=Xingqiu#kit-T256");
    assert.equal(entityHref(homa), null);
  });

  it("renderEntityChip emits a hydrate slot marker", () => {
    const html = renderEntityChip(xqC6);
    assert.match(html, /research-entity-slot/);
    assert.match(html, /data-research-entity-key="c:Xingqiu:6"/);
    assert.doesNotMatch(html, /research-entity-constellation/);
    assert.doesNotMatch(html, /Xingqiu C6/);
    assert.doesNotMatch(html, /title=/);
  });

  it("renderResearchAnswer hydrates entity tokens and strips unknowns", () => {
    const html = renderResearchAnswer(
      "Take [[c:Xingqiu:6]] with [[weapon:NotReal]] and **bold**.",
      [xqC6],
      [],
    );
    assert.match(html, /data-research-entity-key="c:Xingqiu:6"/);
    assert.match(html, /research-entity-slot/);
    assert.match(html, /NotReal/);
    assert.doesNotMatch(html, /\[\[/);
    assert.match(html, /<strong>bold<\/strong>/);
  });

  it("renderResearchAnswer hydrates cite superscripts", () => {
    const html = renderResearchAnswer(
      "Combo DPS gain ~20% [[cite:2297]].",
      [],
      [cite2297],
    );
    assert.match(html, /research-cite/);
    assert.match(html, /#research-cite-2297/);
    assert.match(html, />1</);
    assert.doesNotMatch(html, /\[\[cite:/);
  });

  it("renderResearchInline unwraps paragraph and hydrates cites", () => {
    const html = renderResearchInline(
      "~20% damage [[cite:2297]]",
      [],
      [cite2297],
    );
    assert.doesNotMatch(html, /<p>/);
    assert.match(html, /research-cite/);
    assert.doesNotMatch(html, /\[\[cite:/);
  });

  it("renderResearchInline splits cite clusters", () => {
    const cite2300: ResearchCitation = {
      ...cite2297,
      id: 2300,
      heading_path: "Combos",
    };
    const html = renderResearchInline(
      "Adds i-frames [[cite:2297, 2300]]",
      [],
      [cite2297, cite2300],
    );
    assert.doesNotMatch(html, /\[\[cite:/);
    assert.match(html, /research-cite/);
    assert.match(html, /#research-cite-2297/);
    assert.match(html, /#research-cite-2300/);
  });

  it("renderResearchInline keeps disallowed cluster ids as literal cite text", () => {
    const html = renderResearchInline(
      "Adds i-frames [[cite:2297, 9999]]",
      [],
      [cite2297],
    );
    assert.match(html, /#research-cite-2297/);
    assert.match(html, /\[cite:9999\]/);
  });

  it("orderCitationsForDisplay includes comparison text", () => {
    const ordered = orderCitationsForDisplay([cite2297], "Short verdict.", [
      "~20% [[cite:2297]]",
    ]);
    assert.equal(ordered.length, 1);
    assert.equal(ordered[0]?.id, 2297);
  });

  it("renderResearchAnswer namespaces cite anchors per answer prefix", () => {
    const a = renderResearchAnswer("A [[cite:2297]].", [], [cite2297], {
      citeAnchorPrefix: "ra-a-",
    });
    const b = renderResearchAnswer("B [[cite:2297]].", [], [cite2297], {
      citeAnchorPrefix: "ra-b-",
    });
    assert.match(a, /#ra-a-research-cite-2297/);
    assert.match(b, /#ra-b-research-cite-2297/);
    assert.doesNotMatch(a, /#ra-b-research-cite/);
    assert.doesNotMatch(b, /#ra-a-research-cite/);
  });

  it("safeExternalHref allows only http(s)", () => {
    assert.equal(
      safeExternalHref("https://keqingmains.com/hu-tao/"),
      "https://keqingmains.com/hu-tao/",
    );
    assert.equal(safeExternalHref("javascript:alert(1)"), null);
    assert.equal(safeExternalHref("data:text/html,hi"), null);
  });

  it("renderEntityChip escapes entity key HTML", () => {
    const nasty: ResearchEntity = {
      key: `char:X<"y">`,
      type: "character",
      label: `Foo<"bar">`,
      name_id: "Xingqiu",
      description: `desc <script>alert(1)</script> "x"`,
    };
    const html = renderEntityChip(nasty);
    assert.doesNotMatch(html, /<script/);
    assert.match(
      html,
      /data-research-entity-key="char:X&lt;&quot;y&quot;&gt;"/,
    );
    assert.doesNotMatch(html, /title=/);
  });

  it("renderResearchAnswer keeps unknown cite tokens as literal text", () => {
    const html = renderResearchAnswer(
      "Before [[cite:999]] after.",
      [],
      [cite2297],
    );
    assert.match(html, /Before/);
    assert.match(html, /after/);
    assert.match(html, /\[cite:999\]/);
    assert.doesNotMatch(html, /\[\[cite:999\]\]/);
  });

  it("renderResearchAnswer reuses a shared citeDisplayNum map", () => {
    const shared = new Map<number, number>();
    renderResearchAnswer("A [[cite:2297]].", [], [cite2297], {
      citeDisplayNum: shared,
    });
    assert.equal(shared.get(2297), 1);
    const html = renderResearchAnswer("B [[cite:2297]].", [], [cite2297], {
      citeDisplayNum: shared,
    });
    assert.match(html, />1</);
    assert.equal(shared.size, 1);
  });

  it("orderCitationsForDisplay follows markdown appearance", () => {
    const c2 = { ...cite2297, id: 2300 };
    const ordered = orderCitationsForDisplay(
      [cite2297, c2],
      "First [[cite:2300]] then [[cite:2297]].",
    );
    assert.deepEqual(
      ordered.map((c) => c.id),
      [2300, 2297],
    );
  });

  it("orderCitationsForDisplay dedupes trailing citation list entries", () => {
    const ordered = orderCitationsForDisplay(
      [cite2297, cite2297],
      "No inline cites.",
    );
    assert.deepEqual(
      ordered.map((c) => c.id),
      [2297],
    );
  });

  it("citationShortLabel prefers heading leaf", () => {
    assert.equal(citationShortLabel(cite2297), "KeqingMains · C1");
  });

  it("renderResearchAnswer hydrates legacy bracket cites", () => {
    const html = renderResearchAnswer(
      "Particles [2316].",
      [],
      [{ ...cite2297, id: 2316 }],
    );
    assert.match(html, /research-cite/);
    assert.match(html, /#research-cite-2316/);
  });
});

describe("citation helpers", () => {
  it("accepts only non-negative safe integer cite ids", () => {
    assert.equal(isSafeCiteId(0), true);
    assert.equal(isSafeCiteId(2297), true);
    for (const bad of [-1, 1.5, "3", null, Number.MAX_SAFE_INTEGER + 1]) {
      assert.equal(isSafeCiteId(bad), false, String(bad));
    }
  });

  it("turns safe ids into cite tokens and skips the rest", () => {
    assert.deepEqual(citeTokens([4, -1, "x", 7]), ["[[cite:4]]", "[[cite:7]]"]);
    assert.deepEqual(citeTokens(undefined), []);
  });

  it("blobs rank rows as note then tokens, in order", () => {
    assert.deepEqual(
      rankItemsBlob([
        { rank: 1, key: "A", note: "best", citation_ids: [3] },
        { rank: 2, key: "B", citation_ids: [5, 6] },
      ] as never),
      ["best", "[[cite:3]]", "[[cite:5]]", "[[cite:6]]"],
    );
  });

  it("numbers footnotes 1-based in display order", () => {
    const nums = citeDisplayNumbers([
      { id: 40 },
      { id: 12 },
    ] as ResearchCitation[]);
    assert.deepEqual(
      [...nums],
      [
        [40, 1],
        [12, 2],
      ],
    );
  });

  it("renders sups only for numbered, safe ids", () => {
    const nums = new Map([[40, 1]]);
    assert.equal(
      citeSupsHtml([40, 99, -3], nums, "ra-x-"),
      '<sup class="research-cite"><a href="#ra-x-research-cite-40" title="Source 1">1</a></sup>',
    );
    assert.equal(citeSupsHtml(undefined, nums, "ra-x-"), "");
  });
});

describe("resolveGearEntity", () => {
  const entities = [
    {
      key: "weapon:FavoniusSword",
      type: "weapon",
      label: "Favonius Sword",
      weapon_key: "FavoniusSword",
    },
    {
      key: "set:GladiatorsFinale",
      type: "artifact_set",
      label: "Gladiator's Finale",
      set_key: "GladiatorsFinale",
    },
    {
      key: "c:Xingqiu",
      type: "character",
      label: "Xingqiu",
      name_id: "Xingqiu",
    },
  ] as ResearchEntity[];
  const index = indexResearchEntities(entities);

  it("indexes by key, name_id, and lower-cased weapon / set key + label", () => {
    assert.equal(index.byKey.get("c:Xingqiu")?.label, "Xingqiu");
    assert.equal(index.byNameId.get("Xingqiu")?.key, "c:Xingqiu");
    assert.equal(
      index.byWeapon.get("favoniussword")?.key,
      "weapon:FavoniusSword",
    );
    assert.equal(
      index.bySet.get("gladiator's finale")?.key,
      "set:GladiatorsFinale",
    );
  });

  it("matches label, GOOD key, folded text, and strips a refinement suffix", () => {
    for (const raw of [
      "Favonius Sword",
      "FavoniusSword",
      "favonius-sword",
      "Favonius Sword (R5)",
      "FavoniusSword [r1]",
    ]) {
      assert.equal(
        resolveGearEntity(index, "weapon", [raw])?.key,
        "weapon:FavoniusSword",
        raw,
      );
    }
    assert.equal(
      resolveGearEntity(index, "set", ["Gladiators Finale"])?.key,
      "set:GladiatorsFinale",
    );
  });

  it("tries candidates in order and keeps kinds apart", () => {
    assert.equal(
      resolveGearEntity(index, "weapon", [null, "", "FavoniusSword"])?.key,
      "weapon:FavoniusSword",
    );
    assert.equal(resolveGearEntity(index, "set", ["Favonius Sword"]), null);
    assert.equal(resolveGearEntity(index, "weapon", ["Mistsplitter"]), null);
  });

  it("never matches a key-less entity through a punctuation-only candidate", () => {
    const keyless = indexResearchEntities([
      { key: "weapon:x", type: "weapon", label: "Some Bow" },
    ] as ResearchEntity[]);
    assert.equal(resolveGearEntity(keyless, "weapon", ["—", "★★"]), null);
  });
});

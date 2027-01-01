/**
 * Run: pnpm exec tsx --test src/lib/architecture.test.ts
 */
import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  boardsLane,
  componentSize,
  desktopImports,
  gameLogicImports,
  importStyle,
  importsOf,
  loadSourceFiles,
  modalShell,
  noBarrels,
  oneCdnFetch,
  oneSupabaseClient,
  oneValkeyClient,
  resolveSpec,
  rosterStoreOneWriter,
  serverBoundary,
  shortUiText,
  staleLargeComponentBudgets,
  staleLegacyModalShells,
  staticDataLane,
  type SourceFile,
} from "./architecture-rules.ts";
import { prng } from "./testing/prng.ts";

const root = path.resolve(import.meta.dirname, "../..");
const repo = loadSourceFiles(root);

const file = (filePath: string, text: string): SourceFile => ({
  path: filePath,
  text,
});

describe("scanner", () => {
  it("finds static, re-export, side-effect and dynamic imports, ignoring comments", () => {
    const refs = importsOf(
      file(
        "src/lib/x.ts",
        [
          'import a from "#lib/a.js";',
          "import {",
          "  b,",
          '} from "./b.js";',
          'export * from "#lib/c.js";',
          'import "#lib/d.css";',
          'const e = await import("#lib/e.js");',
          '// import f from "#lib/f.js";',
          '/* import("#lib/g.svelte") */',
          'const url = "https://example.com/x";',
          'const h = import("#lib/h.js",);',
          'const i = import("#lib/i.js", {});',
        ].join("\n"),
      ),
    );
    assert.deepEqual(refs, [
      { spec: "#lib/a.js", line: 1 },
      { spec: "./b.js", line: 2 },
      { spec: "#lib/c.js", line: 5 },
      { spec: "#lib/d.css", line: 6 },
      { spec: "#lib/e.js", line: 7 },
      { spec: "#lib/h.js", line: 11 },
      { spec: "#lib/i.js", line: 12 },
    ]);
  });

  it("ignores HTML comments in .svelte files", () => {
    const refs = importsOf(
      file(
        "src/lib/ui/components/X.svelte",
        '<!-- import("#lib/ui/components/SomeSheet.svelte") -->\n<script lang="ts">\n  import Y from "#lib/ui/components/Y.svelte";\n</script>\n',
      ),
    );
    assert.deepEqual(refs, [{ spec: "#lib/ui/components/Y.svelte", line: 3 }]);
  });

  it("resolves #lib and relative specs, not packages or $app", () => {
    assert.equal(
      resolveSpec("src/routes/a/+page.svelte", "#lib/x.js"),
      "src/lib/x.js",
    );
    assert.equal(resolveSpec("src/lib/a/b.ts", "../c/d.js"), "src/lib/c/d.js");
    assert.equal(resolveSpec("src/lib/a/b.ts", "./e.js"), "src/lib/a/e.js");
    assert.equal(resolveSpec("src/lib/a/b.ts", "svelte/store"), null);
    assert.equal(resolveSpec("src/lib/a/b.ts", "$app/env/private"), null);
  });
});

describe("rule 1: static data lane", () => {
  it("repo has no violations", () => {
    assert.deepEqual(staticDataLane(repo), []);
  });

  it("flags JSON from src/lib/data outside equipment-data.ts", () => {
    const violations = staticDataLane([
      file(
        "src/lib/boards/x.ts",
        'import bases from "#lib/data/weapon-bases.json";',
      ),
      file(
        "src/lib/ui/Y.svelte",
        '<script>\n  const m = import("../data/artifact-sets.json");\n</script>',
      ),
    ]);
    assert.equal(violations.length, 2);
  });

  it("lets only their owners read the other data files", () => {
    for (const [name, owner] of [
      ["game-builds", "src/lib/server/game-builds.ts"],
      ["talent-guides", "src/lib/server/talent-guides.ts"],
      ["weapon-guides", "src/lib/server/weapon-guides.ts"],
      ["achievements", "src/lib/roster/achievement-catalog.ts"],
    ]) {
      const read = `import data from "#lib/data/${name}.json";`;
      assert.deepEqual(staticDataLane([file(owner, read)]), []);
      assert.equal(staticDataLane([file("src/lib/x.ts", read)]).length, 1);
      const bases = read.replace(name, "weapon-bases");
      assert.equal(staticDataLane([file(owner, bases)]).length, 1);
    }
  });
});

describe("rule 2: modal shell", () => {
  it("repo has no violations", () => {
    assert.deepEqual(modalShell(repo), []);
  });

  it("flags focus-trap / body-scroll-lock outside the shell owners", () => {
    const violations = modalShell([
      file(
        "src/lib/ui/components/NewPopup.svelte",
        '<script lang="ts">\n  import { trapTabKey } from "#lib/ui/focus-trap.js";\n</script>',
      ),
    ]);
    assert.equal(violations.length, 1);
    assert.equal(violations[0].line, 2);
  });

  it("ratchet: every LEGACY_MODAL_SHELLS entry still copies the shell", () => {
    assert.deepEqual(staleLegacyModalShells(repo), []);
    const fixed = file(
      "src/lib/ui/components/OldPopup.svelte",
      '<script lang="ts">\n</script>',
    );
    assert.deepEqual(staleLegacyModalShells([fixed], [fixed.path]), [
      {
        file: fixed.path,
        line: 1,
        message: `${fixed.path} no longer copies the modal shell — remove it from LEGACY_MODAL_SHELLS`,
      },
    ]);
  });
});

describe("rule 3: no barrels", () => {
  it("repo has no violations", () => {
    assert.deepEqual(noBarrels(repo), []);
  });

  it("flags index.ts / index.js under src/lib", () => {
    const violations = noBarrels([
      file("src/lib/index.ts", 'export * from "#lib/utils.js";'),
      file("src/lib/boards/index.js", ""),
    ]);
    assert.equal(violations.length, 2);
  });
});

describe("rule 4: server boundary", () => {
  it("repo has no violations", () => {
    assert.deepEqual(serverBoundary(repo), []);
  });

  it("flags server-only imports from client-reachable modules", () => {
    const fixtures = file(
      "src/lib/e2e/fixtures.ts",
      'import { cache } from "#lib/server/cache.js";',
    );
    const violations = serverBoundary([
      file(
        "src/lib/stores/x.ts",
        'import { cache } from "#lib/server/cache.js";',
      ),
      file(
        "src/routes/+page.svelte",
        '<script>\n  import { env } from "$app/env/private";\n</script>',
      ),
      file(
        "src/routes/+page.ts",
        'import { serverDb } from "../lib/server/supabaseServer.js";',
      ),
      file(
        "src/routes/+page.server.ts",
        'import { cache } from "#lib/server/cache.js";',
      ),
      fixtures,
      file(
        "src/lib/ui/Z.svelte",
        '<script>\n  import { e2eCharacters } from "#lib/e2e/fixtures.js";\n</script>',
      ),
    ]);
    assert.deepEqual(
      violations.map((v) => v.file),
      [
        "src/lib/stores/x.ts",
        "src/routes/+page.svelte",
        "src/routes/+page.ts",
        fixtures.path,
      ],
    );
  });
});

describe("rule 5: import style", () => {
  it("repo has no violations", () => {
    assert.deepEqual(importStyle(repo), []);
  });

  it("flags ../ in src/lib and #lib specs without an extension", () => {
    const violations = importStyle([
      file(
        "src/lib/boards/x.ts",
        'import { a } from "../utils.js";\nimport { b } from "./y.js";',
      ),
      file(
        "src/routes/+page.svelte",
        '<script>\n  import { c } from "#lib/utils";\n</script>',
      ),
      file("src/routes/+page.ts", 'import type { PageLoad } from "./$types";'),
    ]);
    assert.deepEqual(
      violations.map((v) => [v.file, v.line]),
      [
        ["src/lib/boards/x.ts", 1],
        ["src/routes/+page.svelte", 2],
      ],
    );
  });
});

describe("rule 6: roster store has one writer", () => {
  it("repo has no violations", () => {
    assert.deepEqual(rosterStoreOneWriter(repo), []);
  });

  it("flags charactersOwned.set / .update outside roster-sync.ts", () => {
    const violations = rosterStoreOneWriter([
      file(
        "src/lib/app/x.ts",
        "charactersOwned.set([]);\n// charactersOwned.set([]);",
      ),
      file(
        "src/routes/+page.svelte",
        "<script>\n  charactersOwned.update((r) => r);\n</script>",
      ),
      file("src/lib/app/roster-sync.ts", "charactersOwned.set([]);"),
    ]);
    assert.deepEqual(
      violations.map((v) => [v.file, v.line]),
      [
        ["src/lib/app/x.ts", 1],
        ["src/routes/+page.svelte", 2],
      ],
    );
  });
});

describe("rule 7: boards lane", () => {
  it("repo has no violations", () => {
    assert.deepEqual(boardsLane(repo), []);
  });

  it("flags /api/static literals outside stores/boards.ts", () => {
    const violations = boardsLane([
      file(
        "src/lib/app/x.ts",
        'await fetch("/api/static");\n// fetch("/api/static")',
      ),
      file("src/lib/app/y.ts", "const url = `/api/static?_=${Date.now()}`;"),
      file("src/lib/stores/boards.ts", 'await fetch("/api/static");'),
      file("src/routes/api/teams/+server.ts", 'const k = "/api/static";'),
    ]);
    assert.deepEqual(
      violations.map((v) => [v.file, v.line]),
      [
        ["src/lib/app/x.ts", 1],
        ["src/lib/app/y.ts", 1],
      ],
    );
  });
});

describe("rule 8: component size", () => {
  const lines = (n: number) =>
    Array.from({ length: n }, () => "<p></p>").join("\n");

  it("repo has no violations", () => {
    assert.deepEqual(componentSize(repo), []);
  });

  it("flags unlisted components over 600 lines and listed ones over budget", () => {
    const violations = componentSize(
      [
        file("src/lib/ui/components/Big.svelte", lines(601)),
        file("src/lib/ui/components/Ok.svelte", lines(600)),
        file("src/lib/ui/components/Listed.svelte", lines(701)),
        file("src/lib/ui/components/Held.svelte", lines(700)),
      ],
      {
        "src/lib/ui/components/Listed.svelte": 700,
        "src/lib/ui/components/Held.svelte": 700,
      },
    );
    assert.deepEqual(
      violations.map((v) => v.file),
      [
        "src/lib/ui/components/Big.svelte",
        "src/lib/ui/components/Listed.svelte",
      ],
    );
  });

  it("ratchet: every LARGE_COMPONENT_BUDGETS entry is still oversized", () => {
    assert.deepEqual(staleLargeComponentBudgets(repo), []);
    const split = file("src/lib/ui/components/WasBig.svelte", lines(600));
    const gone = "src/lib/ui/components/Deleted.svelte";
    assert.deepEqual(
      staleLargeComponentBudgets([split], { [split.path]: 900, [gone]: 900 }),
      [
        {
          file: split.path,
          line: 1,
          message: `${split.path} is now compliant — remove it from LARGE_COMPONENT_BUDGETS`,
        },
        {
          file: gone,
          line: 1,
          message: `${gone} is now compliant — remove it from LARGE_COMPONENT_BUDGETS`,
        },
      ],
    );
  });
});

describe("rule 9: one Supabase client", () => {
  it("repo has no violations", () => {
    assert.deepEqual(oneSupabaseClient(repo), []);
  });

  it("flags @supabase/supabase-js outside supabaseServer.ts", () => {
    const violations = oneSupabaseClient([
      file(
        "src/lib/server/x.ts",
        'import { createClient } from "@supabase/supabase-js";',
      ),
      file(
        "src/lib/y.ts",
        '// import x from "@supabase/supabase-js";\nimport type { SupabaseClient } from "@supabase/supabase-js";',
      ),
      file(
        "src/lib/server/supabaseServer.ts",
        'import { createClient } from "@supabase/supabase-js";',
      ),
    ]);
    assert.deepEqual(
      violations.map((v) => [v.file, v.line]),
      [
        ["src/lib/server/x.ts", 1],
        ["src/lib/y.ts", 2],
      ],
    );
  });
});

describe("rule 10: one Valkey client", () => {
  it("repo has no violations", () => {
    assert.deepEqual(oneValkeyClient(repo), []);
  });

  it("flags redis / @redis/* outside valkey.ts", () => {
    const violations = oneValkeyClient([
      file("src/lib/server/x.ts", 'import { createClient } from "redis";'),
      file("src/lib/server/y.ts", 'const m = await import("@redis/client");'),
      file("src/lib/server/valkey.ts", 'import { createClient } from "redis";'),
      file("src/lib/server/z.ts", 'import x from "redis-mock";'),
    ]);
    assert.deepEqual(
      violations.map((v) => v.file),
      ["src/lib/server/x.ts", "src/lib/server/y.ts"],
    );
  });
});

describe("rule 11: short UI text", () => {
  const long = Array.from({ length: 21 }, () => "word").join(" ");
  const short = Array.from({ length: 20 }, () => "word").join(" ");

  it("repo has no violations", () => {
    assert.deepEqual(shortUiText(repo), []);
  });

  it("flags long paragraphs, tooltips and lede / hint props", () => {
    const violations = shortUiText([
      file("src/routes/a.svelte", `<h1>Hi</h1>\n<p class="x">${long}</p>`),
      file("src/routes/b.svelte", `<HoverTooltip>${long}</HoverTooltip>`),
      file("src/routes/c.svelte", `<InfoPopover>${long}</InfoPopover>`),
      file("src/routes/d.svelte", `<Section lede="${long}" />`),
      file("src/routes/e.svelte", `<Row hint="${long}" />`),
    ]);
    assert.deepEqual(
      violations.map((v) => [v.file, v.line]),
      [
        ["src/routes/a.svelte", 2],
        ["src/routes/b.svelte", 1],
        ["src/routes/c.svelte", 1],
        ["src/routes/d.svelte", 1],
        ["src/routes/e.svelte", 1],
      ],
    );
  });

  it("adds the text around a condition to its longest branch", () => {
    const ten = Array.from({ length: 10 }, () => "word").join(" ");
    const around = (inner: string) =>
      shortUiText([
        file("src/routes/a.svelte", `<p>${ten} ${inner} ${ten}</p>`),
      ]);
    assert.equal(around("{#if x}yes{:else}no{/if}").length, 1);
    assert.equal(
      around("{#if f({ a: 1 })}{#if y}a{:else}b c{/if}{:else}d{/if}").length,
      1,
    );
    assert.deepEqual(around("{#if x}{a}{:else}{b}{/if}"), []);
  });

  it("counts only what shows at once, and skips dev pages and exceptions", () => {
    const violations = shortUiText(
      [
        file("src/routes/a.svelte", `<p>${short}</p>`),
        file(
          "src/routes/b.svelte",
          `<p>{#if x}${short}{:else}${short}{/if}</p>`,
        ),
        file("src/routes/c.svelte", `<p>{fn({ a: "${long}" })}</p>`),
        file("src/routes/d.svelte", `<!-- <p>${long}</p> -->`),
        file("src/routes/dev/e.svelte", `<p>${long}</p>`),
        file("src/routes/f.svelte", `<p>${long}</p>`),
      ],
      { "src/routes/f.svelte": "warning" },
    );
    assert.deepEqual(violations, []);
  });
});

describe("rule 12: one way to fetch a CDN file", () => {
  it("repo has no violations", () => {
    assert.deepEqual(oneCdnFetch(repo), []);
  });

  it("flags a server loader that calls fetchWithTimeout itself", () => {
    const load = 'import { fetchWithTimeout } from "#lib/cdn-fetch.js";';
    const violations = oneCdnFetch([
      file("src/lib/server/x.ts", `// a loader\n${load}`),
      file("src/lib/server/y.ts", `${load}\nAbortSignal.timeout(1);`),
      file("src/lib/server/z.test.ts", load),
      file("src/lib/server/cdn-file.ts", load),
      file("src/lib/server/comment.ts", "// like fetchWithTimeout"),
      file("src/lib/app/browser.ts", load),
    ]);
    assert.deepEqual(
      violations.map((v) => [v.file, v.line]),
      [
        ["src/lib/server/x.ts", 2],
        ["src/lib/server/y.ts", 1],
      ],
    );
  });
});

describe("rule 13: game logic doesn't reach up", () => {
  it("repo has no violations", () => {
    assert.deepEqual(gameLogicImports(repo), []);
  });

  it("flags app, stores, ui, server and route imports, types too", () => {
    const from = (path: string, spec: string) =>
      file(path, `import type { X } from "${spec}";`);
    const violations = gameLogicImports([
      from("src/lib/planner/a.ts", "#lib/app/x.js"),
      from("src/lib/boards/b.ts", "#lib/stores/x.js"),
      from("src/lib/characters/c.svelte.ts", "#lib/ui/x.js"),
      from("src/lib/roster/d.ts", "#lib/server/x.js"),
      from("src/lib/roster/e.ts", "../../routes/x.js"),
      from("src/lib/planner/f.ts", "#lib/roster/x.js"),
      from("src/lib/planner/g.ts", "#lib/utils.js"),
      from("src/lib/planner/h.test.ts", "#lib/app/x.js"),
      from("src/lib/app/i.ts", "#lib/stores/x.js"),
      file("src/lib/planner/j.ts", '// import "#lib/app/x.js";'),
    ]);
    assert.deepEqual(
      violations.map((v) => v.file),
      [
        "src/lib/planner/a.ts",
        "src/lib/boards/b.ts",
        "src/lib/characters/c.svelte.ts",
        "src/lib/roster/d.ts",
        "src/lib/roster/e.ts",
      ],
    );
  });
});

describe("rule 14: what the desktop pages can use", () => {
  const page = (text: string) => file("app-pages/src/A.svelte", text);
  const chains = (pages: SourceFile[], site: SourceFile[]) =>
    desktopImports(pages, site).map(({ message }) =>
      message.split("through ")[1].split(" → "),
    );

  it("repo has no violations", () => {
    const pages = loadSourceFiles(root, "app-pages/src");
    assert.ok(pages.length > 20);
    assert.deepEqual(desktopImports(pages, repo), []);
  });

  it("flags site-only code and SvelteKit, however it's imported", () => {
    const direct = [
      "#lib/stores/roster.js",
      "#lib/app/goals-sync.js",
      "#lib/server/cache.js",
      "#lib/api/http.js",
      "#lib/auth-client.js",
      "../../src/lib/stores/roster.ts",
      "../../src/routes/characters/pane-data.ts",
      "$app/state",
      "$env/static/public",
      "@sveltejs/kit",
    ];
    for (const spec of direct) {
      const code = `<script>import { x } from "${spec}";</script>`;
      assert.equal(chains([page(code)], []).length, 1, spec);
    }
    const allowed = [
      "#lib/planner/x.js",
      "#lib/utils.js",
      "../../src/lib/data/weapon-index.json",
      "svelte",
      "@sveltejs/vite-plugin-svelte",
      "./app/x.ts",
    ];
    for (const spec of allowed) {
      const code = `<script>import { x } from "${spec}";</script>`;
      assert.deepEqual(chains([page(code)], []), [], spec);
    }
  });

  it("follows imports, and shows the way there", () => {
    const site = [
      file("src/lib/ui/Tip.svelte", '<script>import "./tip.js";</script>'),
      // A cycle, with the store past it.
      file(
        "src/lib/ui/tip.ts",
        'import "#lib/ui/Tip.svelte";\nimport "#lib/stores/preferences.js";',
      ),
      file(
        "src/lib/ui/Plain.svelte",
        '<script>import "#lib/utils.js";</script>',
      ),
      file("src/lib/utils.ts", "export const x = 1;"),
    ];
    const pages = [
      page('<script>import "#lib/ui/Tip.svelte";</script>'),
      page('<script>import "#lib/ui/Plain.svelte";</script>'),
      file("app-pages/src/a.test.ts", 'import "#lib/ui/Tip.svelte";'),
    ];
    assert.deepEqual(chains(pages, site), [
      [
        "src/lib/ui/Tip.svelte",
        "src/lib/ui/tip.js",
        "src/lib/stores/preferences.js",
      ],
    ]);
  });

  it("flags a page exactly when it can reach a store, cycles included", () => {
    let [flagged, clean] = [0, 0];
    for (let seed = 1; seed <= 500; seed++) {
      const r = prng(seed);
      const n = 2 + r.int(7);
      const name = (i: number) => `src/lib/roster/f${i}`;
      const links = Array.from({ length: n }, () =>
        Array.from({ length: r.int(3) }, () => r.int(n)),
      );
      const stored = links.map(() => r.int(5) === 0);
      const site = links.map((to, i) =>
        file(
          `${name(i)}.ts`,
          [
            ...to.map((j) => `import "#lib/roster/f${j}.js";`),
            ...(stored[i] ? ['import "#lib/stores/roster.js";'] : []),
          ].join("\n"),
        ),
      );
      // Slow and obvious: spread "reaches a store" until nothing changes.
      const reaches = [...stored];
      for (let round = 0; round < n; round++) {
        links.forEach((to, i) => {
          if (to.some((j) => reaches[j])) reaches[i] = true;
        });
      }
      const pages = links.map((_, i) =>
        file(`app-pages/src/p${i}.ts`, `import "#lib/roster/f${i}.js";`),
      );
      assert.deepEqual(
        desktopImports(pages, site).map((v) => v.file),
        pages.filter((_, i) => reaches[i]).map((p) => p.path),
        `seed ${seed}`,
      );
      for (const hit of reaches) hit ? flagged++ : clean++;
    }
    assert.ok(flagged > 300 && clean > 300);
  });
});

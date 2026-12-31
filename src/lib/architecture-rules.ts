/**
 * Architecture rules from AGENTS.md ("one entry point per concern"), checked
 * over comment-stripped source text. Pure functions over `SourceFile[]` so
 * architecture.test.ts can run them against the repo and against synthetic input.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export type SourceFile = { path: string; text: string };
export type Violation = { file: string; line: number; message: string };
export type ImportRef = { spec: string; line: number };

const SOURCE_EXTENSIONS = new Set([".ts", ".js", ".svelte"]);

export function loadSourceFiles(root: string, folder = "src"): SourceFile[] {
  const files: SourceFile[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
        files.push({
          path: path.relative(root, full).split(path.sep).join("/"),
          text: readFileSync(full, "utf8"),
        });
      }
    }
  };
  walk(path.join(root, folder));
  return files;
}

function isTest(filePath: string): boolean {
  return /\.(test|spec)\.ts$/.test(filePath);
}

// ── Comment stripping ────────────────────────────────────────────────────────
// Comments become spaces (newlines kept) so offsets and line numbers survive.

const REGEX_PREFIX_CHARS = new Set("(,=:[!&|?{};+-*%<>~^".split(""));
const REGEX_PREFIX_WORDS = new Set([
  "return",
  "typeof",
  "case",
  "in",
  "of",
  "delete",
  "void",
  "throw",
  "new",
  "else",
  "do",
  "yield",
  "await",
]);

const blank = (s: string) => s.replace(/[^\n]/g, " ");

function stripJsComments(src: string): string {
  let out = "";
  let i = 0;
  let mode: "code" | "tpl" = "code";
  const exprBraces: number[] = [];
  let lastSignificant = "";
  let lastWord = "";

  const regexAllowed = () =>
    lastSignificant === "" ||
    REGEX_PREFIX_CHARS.has(lastSignificant) ||
    REGEX_PREFIX_WORDS.has(lastWord);

  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];

    if (mode === "tpl") {
      if (c === "\\") {
        out += src.slice(i, i + 2);
        i += 2;
      } else if (c === "`") {
        out += c;
        i++;
        mode = "code";
        lastSignificant = "`";
        lastWord = "";
      } else if (c === "$" && next === "{") {
        out += "${";
        i += 2;
        exprBraces.push(0);
        mode = "code";
        lastSignificant = "{";
        lastWord = "";
      } else {
        out += c;
        i++;
      }
      continue;
    }

    if (c === "/" && next === "/") {
      const end = src.indexOf("\n", i);
      const stop = end === -1 ? src.length : end;
      out += blank(src.slice(i, stop));
      i = stop;
      continue;
    }
    if (c === "/" && next === "*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end === -1 ? src.length : end + 2;
      out += blank(src.slice(i, stop));
      i = stop;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c && src[j] !== "\n") {
        j += src[j] === "\\" ? 2 : 1;
      }
      out += src.slice(i, j + 1);
      i = j + 1;
      lastSignificant = c;
      lastWord = "";
      continue;
    }
    if (c === "`") {
      out += c;
      i++;
      mode = "tpl";
      continue;
    }
    if (c === "/" && regexAllowed()) {
      let j = i + 1;
      let inClass = false;
      while (j < src.length && src[j] !== "\n") {
        if (src[j] === "\\") j++;
        else if (src[j] === "[") inClass = true;
        else if (src[j] === "]") inClass = false;
        else if (src[j] === "/" && !inClass) break;
        j++;
      }
      out += src.slice(i, j + 1);
      i = j + 1;
      lastSignificant = "/";
      lastWord = "";
      continue;
    }

    if (exprBraces.length > 0) {
      const top = exprBraces.length - 1;
      if (c === "{") exprBraces[top]++;
      else if (c === "}") {
        if (exprBraces[top] === 0) {
          exprBraces.pop();
          out += c;
          i++;
          mode = "tpl";
          continue;
        }
        exprBraces[top]--;
      }
    }

    if (/[A-Za-z_$]/.test(c)) {
      const word = /^[A-Za-z0-9_$]+/.exec(src.slice(i, i + 64))![0];
      out += word;
      i += word.length;
      lastSignificant = "a";
      lastWord = word;
      continue;
    }
    if (!/\s/.test(c)) {
      lastSignificant = c;
      lastWord = "";
    }
    out += c;
    i++;
  }
  return out;
}

const strippedCache = new WeakMap<SourceFile, string>();

/** Source text with comments blanked out; `.svelte` also loses `<!-- -->`. */
function strippedText(file: SourceFile): string {
  const cached = strippedCache.get(file);
  if (cached !== undefined) return cached;
  let text: string;
  if (file.path.endsWith(".svelte")) {
    text = file.text
      .replace(/<!--[\s\S]*?-->/g, blank)
      .replace(
        /(<script\b[^>]*>)([\s\S]*?)(<\/script>)/g,
        (_m, open: string, body: string, close: string) =>
          open + stripJsComments(body) + close,
      );
  } else {
    text = stripJsComments(file.text);
  }
  strippedCache.set(file, text);
  return text;
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

// ── Imports ──────────────────────────────────────────────────────────────────

const IMPORT_PATTERNS = [
  /\b(?:import|export)\b[^;'"`()]*?\bfrom\s*(["'])([^"'\n]+)\1/g,
  /\bimport\s*(["'])([^"'\n]+)\1/g,
  /\bimport\s*\(\s*(["'`])([^"'`\n]+)\1\s*[,)]/g,
];

export function importsOf(file: SourceFile): ImportRef[] {
  const text = strippedText(file);
  const refs: { spec: string; index: number }[] = [];
  for (const pattern of IMPORT_PATTERNS) {
    for (const m of text.matchAll(pattern)) {
      refs.push({ spec: m[2], index: m.index });
    }
  }
  return refs
    .sort((a, b) => a.index - b.index)
    .map(({ spec, index }) => ({ spec, line: lineAt(text, index) }));
}

/** Repo-relative target of `spec`, or null for packages and `$app/*`. */
export function resolveSpec(fromPath: string, spec: string): string | null {
  if (spec.startsWith("#lib/")) return `src/lib/${spec.slice("#lib/".length)}`;
  if (spec.startsWith("./") || spec.startsWith("../")) {
    return path.posix.normalize(
      path.posix.join(path.posix.dirname(fromPath), spec),
    );
  }
  return null;
}

/** `x.js` and `x.ts` name the same module (TS import convention). */
const moduleId = (p: string) =>
  p.replace(/\?.*$/, "").replace(/\.(js|ts)$/, "");

function resolvedImports(file: SourceFile) {
  return importsOf(file).map((ref) => ({
    ...ref,
    target: resolveSpec(file.path, ref.spec),
  }));
}

// ── Rule 1: static data lane ────────────────────────────────────────────────

const STATIC_DATA_OWNER = "src/lib/equipment/equipment-data.ts";
/** Data that isn't the equipment loader's: each file has one other owner. */
const OTHER_DATA_OWNERS: Record<string, string> = {
  "src/lib/data/game-builds.json": "src/lib/server/game-builds.ts",
  "src/lib/data/talent-guides.json": "src/lib/server/talent-guides.ts",
  "src/lib/data/weapon-guides.json": "src/lib/server/weapon-guides.ts",
  "src/lib/data/achievements.json": "src/lib/roster/achievement-catalog.ts",
  "src/lib/data/wish-names-chs.json": "src/lib/pulls/pull-items.ts",
};

export function staticDataLane(files: SourceFile[]): Violation[] {
  const message =
    "Static game data loads through equipment-data.ts (ensureEquipmentData / ensureBaseStatData / ensureWeaponRefinements); import its lookups instead of the JSON.";
  return files
    .filter((f) => !isTest(f.path) && f.path !== STATIC_DATA_OWNER)
    .flatMap((f) =>
      resolvedImports(f)
        .filter(
          ({ target }) =>
            target?.startsWith("src/lib/data/") &&
            /\.json(\?.*)?$/.test(target) &&
            OTHER_DATA_OWNERS[target] !== f.path,
        )
        .map(({ line }) => ({ file: f.path, line, message })),
    );
}

// ── Rule 2: modal shell (ratchet) ───────────────────────────────────────────

const MODAL_HELPERS = [
  "src/lib/ui/focus-trap.ts",
  "src/lib/ui/body-scroll-lock.ts",
].map(moduleId);

// Empty: every modal uses ModalSheet. Never add to this list.
const LEGACY_MODAL_SHELLS: readonly string[] = [];

const MODAL_HELPER_OWNERS = new Set<string>([
  "src/lib/ui/components/ModalSheet.svelte",
  "src/lib/ui/components/hover-tooltip/TipSheet.svelte",
  // Calls clearOrphanBodyScrollLock() on navigation; it owns no shell.
  "src/routes/+layout.svelte",
  ...LEGACY_MODAL_SHELLS,
]);

const importsModalHelper = (file: SourceFile) =>
  resolvedImports(file).filter(
    ({ target }) => target !== null && MODAL_HELPERS.includes(moduleId(target)),
  );

export function modalShell(files: SourceFile[]): Violation[] {
  const message = "Modals/sheets use ModalSheet.svelte; don't copy the shell.";
  return files
    .filter((f) => !isTest(f.path) && !MODAL_HELPER_OWNERS.has(f.path))
    .flatMap((f) =>
      importsModalHelper(f).map(({ line }) => ({
        file: f.path,
        line,
        message,
      })),
    );
}

/** Every LEGACY_MODAL_SHELLS entry must still copy the shell, so the list only shrinks. */
export function staleLegacyModalShells(
  files: SourceFile[],
  legacy: readonly string[] = LEGACY_MODAL_SHELLS,
): Violation[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  return legacy
    .filter((p) => {
      const file = byPath.get(p);
      return !file || importsModalHelper(file).length === 0;
    })
    .map((p) => ({
      file: p,
      line: 1,
      message: `${p} no longer copies the modal shell — remove it from LEGACY_MODAL_SHELLS`,
    }));
}

// ── Rule 3: no barrels ──────────────────────────────────────────────────────

export function noBarrels(files: SourceFile[]): Violation[] {
  const message = "No #lib barrel — import the module you need.";
  return files
    .filter((f) => /^src\/lib\/(.+\/)?index\.(ts|js)$/.test(f.path))
    .map((f) => ({ file: f.path, line: 1, message }));
}

// ── Rule 4: server boundary ─────────────────────────────────────────────────

const SERVER_ROUTE_FILES = new Set([
  "+server.ts",
  "+page.server.ts",
  "+layout.server.ts",
]);
const SERVER_ROOT_FILES = new Set([
  "src/hooks.server.ts",
  "src/instrumentation.server.ts",
]);

function isServerFile(filePath: string): boolean {
  return (
    filePath.startsWith("src/lib/server/") ||
    SERVER_ROOT_FILES.has(filePath) ||
    (filePath.startsWith("src/routes/") &&
      SERVER_ROUTE_FILES.has(path.posix.basename(filePath)))
  );
}

/** src/lib/e2e files are server-only while every non-test importer is a server file. */
function serverOnlyE2eFiles(files: SourceFile[]): Set<string> {
  const e2e = files.filter((f) => f.path.startsWith("src/lib/e2e/"));
  const clientImported = new Set<string>();
  for (const f of files) {
    if (isTest(f.path) || isServerFile(f.path)) continue;
    for (const { target } of resolvedImports(f)) {
      if (target?.startsWith("src/lib/e2e/"))
        clientImported.add(moduleId(target));
    }
  }
  return new Set(
    e2e.map((f) => f.path).filter((p) => !clientImported.has(moduleId(p))),
  );
}

export function serverBoundary(files: SourceFile[]): Violation[] {
  const message =
    "Server-only code (src/lib/server, $app/env/private) can't be imported from client-reachable modules.";
  const serverE2e = serverOnlyE2eFiles(files);
  return files
    .filter(
      (f) => !isTest(f.path) && !isServerFile(f.path) && !serverE2e.has(f.path),
    )
    .filter((f) => f.path.startsWith("src/"))
    .flatMap((f) =>
      resolvedImports(f)
        .filter(
          ({ spec, target }) =>
            spec === "$app/env/private" ||
            target?.startsWith("src/lib/server/"),
        )
        .map(({ line }) => ({ file: f.path, line, message })),
    );
}

// ── Rule 5: import style ────────────────────────────────────────────────────

const LIB_SPEC_EXTENSION =
  /\.(js|ts|svelte|json|css|png|jpe?g|gif|webp|avif|svg|ico)$/;

export function importStyle(files: SourceFile[]): Violation[] {
  return files
    .filter((f) => !isTest(f.path))
    .flatMap((f) =>
      importsOf(f).flatMap(({ spec, line }) => {
        if (f.path.startsWith("src/lib/") && spec.startsWith("../")) {
          return [
            {
              file: f.path,
              line,
              message: `In-repo imports use #lib/... with a file extension: replace "${spec}" with its #lib/... path.`,
            },
          ];
        }
        if (
          spec.startsWith("#lib/") &&
          !LIB_SPEC_EXTENSION.test(spec.replace(/\?.*$/, ""))
        ) {
          return [
            {
              file: f.path,
              line,
              message: `In-repo imports use #lib/... with a file extension: add the extension to "${spec}" (e.g. .js for a .ts module).`,
            },
          ];
        }
        return [];
      }),
    );
}

// ── Rule 6: roster store has one writer ─────────────────────────────────────

const ROSTER_WRITER = "src/lib/app/roster-sync.ts";

export function rosterStoreOneWriter(files: SourceFile[]): Violation[] {
  const message =
    "charactersOwned is fed only by rosterSync() (app/roster-sync.ts); save through rosterSync().commit(...).";
  return files
    .filter((f) => !isTest(f.path) && f.path !== ROSTER_WRITER)
    .flatMap((f) => {
      const text = strippedText(f);
      return [
        ...text.matchAll(/\bcharactersOwned\s*\.\s*(?:set|update)\s*\(/g),
      ].map((m) => ({ file: f.path, line: lineAt(text, m.index), message }));
    });
}

// ── Rule 7: boards lane ─────────────────────────────────────────────────────

const BOARDS_OWNER = "src/lib/stores/boards.ts";
const STATIC_ROUTE_LITERAL = /(["'`])(?:(?!\1)[^\\\n]|\\.)*?\/api\/static/g;

export function boardsLane(files: SourceFile[]): Violation[] {
  const message =
    "Meta boards load through ensureStaticBoards() (stores/boards.ts).";
  return files
    .filter(
      (f) =>
        !isTest(f.path) &&
        f.path !== BOARDS_OWNER &&
        !f.path.startsWith("src/routes/api/"),
    )
    .flatMap((f) => {
      const text = strippedText(f);
      return [...text.matchAll(STATIC_ROUTE_LITERAL)].map((m) => ({
        file: f.path,
        line: lineAt(text, m.index),
        message,
      }));
    });
}

// ── Rule 8: component size (ratchet) ────────────────────────────────────────

const MAX_COMPONENT_LINES = 600;

// Today's oversized components, each capped at its current line count.
// Only shrink these budgets or remove entries; never add or raise.
const LARGE_COMPONENT_BUDGETS: Record<string, number> = {
  "src/lib/ui/components/PlannerItinerary.svelte": 785,
  "src/routes/dev/ui/sections/SolutionBoardChrome.svelte": 783,
  "src/routes/teams/[slug]/+page.svelte": 759,
  "src/lib/ui/components/InvestmentBuildCard.svelte": 732,
  "src/routes/dev/ui/sections/StatGoalsLayout.svelte": 705,
  "src/lib/ui/components/character/CharacterKitPanel.svelte": 699,
  "src/lib/ui/components/NumberSliderField.svelte": 687,
};

const lineCount = (file: SourceFile) => file.text.split("\n").length;

export function componentSize(
  files: SourceFile[],
  budgets: Record<string, number> = LARGE_COMPONENT_BUDGETS,
): Violation[] {
  return files
    .filter((f) => f.path.endsWith(".svelte"))
    .flatMap((f) => {
      const lines = lineCount(f);
      const budget = budgets[f.path];
      if (budget === undefined && lines > MAX_COMPONENT_LINES) {
        return [
          {
            file: f.path,
            line: 1,
            message: `Components stay under ${MAX_COMPONENT_LINES} lines (${f.path} has ${lines}): split it (see ARCHITECTURE.md: kebab-case child folder + tested logic modules).`,
          },
        ];
      }
      if (budget !== undefined && lines > budget) {
        return [
          {
            file: f.path,
            line: 1,
            message: `Components stay under ${MAX_COMPONENT_LINES} lines: ${f.path} has ${lines} and grew past its budget ${budget} — split instead of growing.`,
          },
        ];
      }
      return [];
    });
}

/** Every LARGE_COMPONENT_BUDGETS entry must still be oversized, so the list only shrinks. */
export function staleLargeComponentBudgets(
  files: SourceFile[],
  budgets: Record<string, number> = LARGE_COMPONENT_BUDGETS,
): Violation[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  return Object.keys(budgets)
    .filter((p) => {
      const file = byPath.get(p);
      return !file || lineCount(file) <= MAX_COMPONENT_LINES;
    })
    .map((p) => ({
      file: p,
      line: 1,
      message: `${p} is now compliant — remove it from LARGE_COMPONENT_BUDGETS`,
    }));
}

// ── Rule 9: one Supabase client ─────────────────────────────────────────────

const SUPABASE_CLIENT_OWNER = "src/lib/server/supabaseServer.ts";

export function oneSupabaseClient(files: SourceFile[]): Violation[] {
  const message =
    "Use serverDb from #lib/server/supabaseServer.js — it carries the 20 s request deadline (withDeadline); a second client bypasses it.";
  return files
    .filter((f) => !isTest(f.path) && f.path !== SUPABASE_CLIENT_OWNER)
    .flatMap((f) =>
      importsOf(f)
        .filter(({ spec }) => spec === "@supabase/supabase-js")
        .map(({ line }) => ({ file: f.path, line, message })),
    );
}

// ── Rule 10: one Valkey client ──────────────────────────────────────────────

const VALKEY_CLIENT_OWNER = "src/lib/server/valkey.ts";

export function oneValkeyClient(files: SourceFile[]): Violation[] {
  const message =
    "Use the helpers in #lib/server/valkey.js — every command there is bounded (withinOr, 1 s) and fails open.";
  return files
    .filter((f) => !isTest(f.path) && f.path !== VALKEY_CLIENT_OWNER)
    .flatMap((f) =>
      importsOf(f)
        .filter(
          ({ spec }) =>
            spec === "redis" ||
            spec.startsWith("redis/") ||
            spec.startsWith("@redis/"),
        )
        .map(({ line }) => ({ file: f.path, line, message })),
    );
}

// ── Rule 11: short UI text (ADR-0021) ───────────────────────────────────────

const MAX_UI_TEXT_WORDS = 20;

// Text a player must read in full before choosing, or opens on purpose.
const LONG_UI_TEXT_ALLOWED: Record<string, string> = {
  "src/lib/ui/components/GoalsSyncConflictPopup.svelte": "one copy is lost",
  "src/lib/ui/components/RosterSyncConflictPopup.svelte": "one copy is lost",
  "src/routes/settings/sections/DeleteSection.svelte": "can't be undone",
  "src/lib/ui/components/TeamNumbersNote.svelte": "opened on purpose",
};

const isPlayerUi = (filePath: string) =>
  filePath.endsWith(".svelte") && !filePath.startsWith("src/routes/dev/");

const wordCount = (text: string) =>
  (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.%-]*/gu) ?? []).length;

/** Words shown at once: markup and expressions dropped, longest branch kept. */
function shownWords(markup: string): number {
  const untilStable = (text: string, step: (t: string) => string): string => {
    const next = step(text);
    return next === text ? text : untilStable(next, step);
  };
  // Innermost braces first, so nested expressions go too.
  const noExpressions = untilStable(markup.replace(/<[^<>]*>/g, " "), (t) =>
    t.replace(/\{(?![#:/])[^{}]*\}/g, " "),
  );
  // Innermost block first: text around a block adds to its longest branch.
  const flat = untilStable(noExpressions, (t) =>
    t.replace(
      /\{#[^{}]*\}((?:(?!\{#)[\s\S])*?)\{\/\w+\}/g,
      (_, body: string) =>
        ` ${body
          .split(/\{:[^{}]*\}/)
          .reduce((a, b) => (wordCount(b) > wordCount(a) ? b : a))} `,
    ),
  );
  return wordCount(flat);
}

/**
 * Static text in paragraphs, tooltips, popovers and `lede` / `hint` props.
 * Text built in a script can't be seen here; review covers it.
 */
export function shortUiText(
  files: SourceFile[],
  allowed: Record<string, string> = LONG_UI_TEXT_ALLOWED,
): Violation[] {
  return files
    .filter((f) => isPlayerUi(f.path) && !(f.path in allowed))
    .flatMap((f) => {
      const markup = f.text.replace(
        /<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g,
        blank,
      );
      const found = [
        ...markup.matchAll(
          /<(p|HoverTooltip|InfoPopover)\b[^>]*>([\s\S]*?)<\/\1>/g,
        ),
      ].map((m) => ({ index: m.index, words: shownWords(m[2]) }));
      for (const m of markup.matchAll(/\b(?:lede|hint)="([^"]*)"/g)) {
        found.push({ index: m.index, words: wordCount(m[1]) });
      }
      return found
        .filter(({ words }) => words > MAX_UI_TEXT_WORDS)
        .map(({ index, words }) => ({
          file: f.path,
          line: markup.slice(0, index).split("\n").length,
          message: `UI text is ${MAX_UI_TEXT_WORDS} words at most (this has ${words}): show it instead, or cut it (ADR-0021).`,
        }));
    });
}

// ── Rule 12: one way to fetch a CDN file ────────────────────────────────────

const CDN_FILE_OWNER = "src/lib/server/cdn-file.ts";

/**
 * `fetchWithTimeout` stops waiting once the headers arrive. `fetchCdn` also
 * bounds the body (ADR-0007).
 */
export function oneCdnFetch(files: SourceFile[]): Violation[] {
  const message =
    "Fetch CDN files through #lib/server/cdn-file.js: fetchWithTimeout alone doesn't bound the body (ADR-0007).";
  return files
    .filter(
      (f) =>
        f.path.startsWith("src/lib/server/") &&
        !isTest(f.path) &&
        f.path !== CDN_FILE_OWNER,
    )
    .flatMap((f) => {
      const text = strippedText(f);
      const index = text.search(/\bfetchWithTimeout\b/);
      if (index < 0) return [];
      const line = text.slice(0, index).split("\n").length;
      return [{ file: f.path, line, message }];
    });
}

// ── Rule 13: game logic doesn't reach up (ADR-0039) ─────────────────────────

const GAME_LOGIC =
  /^src\/lib\/(boards|characters|equipment|investment|patch-notes|planner|research|roster)\//;
const ABOVE_GAME_LOGIC = /^src\/(lib\/(app|server|stores|ui)|routes)\//;

export function gameLogicImports(files: SourceFile[]): Violation[] {
  const message =
    "Game logic can't import app, stores, ui, server or routes, not even a type: take the data as an argument, or move the type here (ADR-0039).";
  return files
    .filter((f) => !isTest(f.path) && GAME_LOGIC.test(f.path))
    .flatMap((f) =>
      resolvedImports(f)
        .filter(({ target }) => target && ABOVE_GAME_LOGIC.test(target))
        .map(({ line }) => ({ file: f.path, line, message })),
    );
}

// ── Rule 14: what the desktop pages can use (ADR-0038) ──────────────────────

const SITE_ONLY =
  /^src\/(routes\/|lib\/(api|app|server|stores)\/|lib\/auth-client\b)/;
const SVELTEKIT = /^(\$app|\$env|\$service-worker|@sveltejs\/kit)(\/|$)/;

/**
 * The desktop pages run without the site's routes, sign-in or stores. Follows
 * every import, so a shared file can't bring one in further down.
 */
export function desktopImports(
  pages: SourceFile[],
  site: SourceFile[],
): Violation[] {
  const files = new Map(site.map((f) => [moduleId(f.path), f]));

  /** The shortest way from an import to something only the site has. */
  function chainTo(first: { spec: string; target: string | null }) {
    const seen = new Set<string>();
    const queue = [{ ...first, before: [] as string[] }];
    for (const { spec, target, before } of queue) {
      if (SVELTEKIT.test(spec)) return [...before, spec];
      if (!target) continue;
      const chain = [...before, target];
      if (SITE_ONLY.test(target)) return chain;
      const file = files.get(moduleId(target));
      if (!file || seen.has(file.path)) continue;
      seen.add(file.path);
      for (const next of resolvedImports(file)) {
        queue.push({ ...next, before: chain });
      }
    }
    return null;
  }

  return pages
    .filter((f) => !isTest(f.path))
    .flatMap((f) =>
      resolvedImports(f).flatMap(({ spec, target, line }) => {
        const chain = chainTo({ spec, target });
        if (!chain) return [];
        return [
          {
            file: f.path,
            line,
            message: `Desktop pages can't use the site's stores, loaders, server code or SvelteKit; pass the data in instead (ADR-0038). Reached through ${chain.join(" → ")}`,
          },
        ];
      }),
    );
}

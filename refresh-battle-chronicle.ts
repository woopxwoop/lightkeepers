import { lstatSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { chromium, type Page, type Response } from "@playwright/test";

import {
  battleChronicleImportPayload,
  battleChronicleModes,
  chronicleRequestAccount,
  decodeObservedBattleChronicle,
  decodeOwnedCharacters,
  decodeOwnedCount,
} from "#lib/boards/battle-chronicle.js";
import { openChronicleProxy } from "#lib/server/battle-chronicle-proxy.js";

const chronicleUrl =
  "https://act.hoyolab.com/app/community-game-records-sea/index.html?bbs_auth_required=true&bbs_presentation_style=fullscreen&gid=2&v=101";
const profile = join(
  process.env.LOCALAPPDATA ?? homedir(),
  "Lightkeepers",
  "Battle Chronicle Browser",
);
const titles = {
  abyss: "Spiral Abyss",
  theater: "Imaginarium Theater",
  stygian: "Stygian Onslaught",
};
type Decoded = NonNullable<ReturnType<typeof decodeObservedBattleChronicle>>;

function isChronicleResponse(response: Response) {
  if (!response.ok()) return false;
  const url = new URL(response.url());
  return (
    url.protocol === "https:" &&
    url.hostname.endsWith(".hoyolab.com") &&
    url.pathname.includes("/game_record/genshin/api/") &&
    ["xhr", "fetch"].includes(response.request().resourceType())
  );
}

async function openMode(
  page: Page,
  mode: Decoded["mode"],
  overviewUrl: string,
) {
  if (mode === "stygian") {
    // Details open only from a cycle with a record: the current one, else the
    // previous. Either way the response covers both.
    const section = page.locator(".hard-challenge-index-block");
    const details = section.getByText("View Challenge Details", {
      exact: true,
    });
    const previous = section.getByText("Previous Lunar Phase", { exact: true });
    try {
      await details.or(previous).first().waitFor({ timeout: 45_000 });
      if (!(await details.isVisible())) await previous.click();
      await details.click({ timeout: 12_000 });
      return true;
    } catch {
      // The account may still be signing in or have no Stygian record.
      return false;
    }
  }

  const title = titles[mode];
  if (mode === "theater") {
    const details = page.getByRole("button", {
      name: "View Performance Details",
      exact: true,
    });
    try {
      if (page.url() !== overviewUrl && !(await details.isVisible())) {
        await page.goto(chronicleUrl, { waitUntil: "commit" });
      }
      await details.click({ timeout: 45_000 });
      return true;
    } catch {
      // The account may still be signing in or have no Theater record.
      return false;
    }
  }

  const control = page
    .getByRole("link", { name: title, exact: true })
    .or(page.getByRole("button", { name: title, exact: true }))
    .or(page.getByRole("tab", { name: title, exact: true }))
    .filter({ visible: true })
    .first();
  try {
    await control.click({ timeout: 12_000 });
    return true;
  } catch {
    // Some Chronicle views only expose the details through their own cards.
    return false;
  }
}

async function refresh(output: string) {
  if (lstatSync(output, { throwIfNoEntry: false })) {
    throw new Error("Choose an output file that does not already exist.");
  }

  const proxy = await openChronicleProxy();
  try {
    await refreshThroughProxy(output, proxy.url);
  } finally {
    await proxy.close();
  }
}

async function refreshThroughProxy(output: string, proxyUrl: string) {
  const context = await chromium.launchPersistentContext(profile, {
    headless: false,
    locale: "en-US",
    proxy: { server: proxyUrl, bypass: "<-loopback>" },
    serviceWorkers: "block",
    acceptDownloads: false,
    args: [
      "--disable-quic",
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    ],
  });
  const records = new Map<Decoded["mode"], Decoded>();
  let abyssCycles: Partial<
    Record<"1" | "2", Extract<Decoded, { mode: "abyss" }>["seasons"]>
  > = {};
  let account: ReturnType<typeof chronicleRequestAccount>;
  let owned: number[] | undefined;
  let ownedCount: number | undefined;
  // The page can show a filtered list, so only a full one counts.
  const hasOwned = () => !!owned && owned.length === ownedCount;
  let done = false;
  const received = {
    abyss: Promise.withResolvers<void>(),
    theater: Promise.withResolvers<void>(),
    stygian: Promise.withResolvers<void>(),
  };
  const complete = Promise.withResolvers<void>();
  const closed = Promise.withResolvers<void>();
  const deadline = new AbortController();

  context.once("close", () => closed.resolve());
  context.on("response", async (response) => {
    if (!isChronicleResponse(response)) return;
    const payload: unknown = await response.json().catch(() => null);
    let result = decodeObservedBattleChronicle(payload);
    const request = response.request();
    const path = new URL(response.url()).pathname;
    const list = path.endsWith("/api/character/list")
      ? decodeOwnedCharacters(payload)
      : undefined;
    const count = path.endsWith("/api/index")
      ? decodeOwnedCount(payload)
      : undefined;
    const source = chronicleRequestAccount(response.url(), request.postData());
    // Once everything is in, the file is being written.
    if (!source || done || !(result || list || count)) return;

    if (account?.uid !== source.uid || account.server !== source.server) {
      if (account) {
        console.log("The Genshin account changed. Starting over for this one.");
      }
      account = source;
      records.clear();
      abyssCycles = {};
      owned = ownedCount = undefined;
    }
    const finish = () => {
      if (records.size < battleChronicleModes.length || !hasOwned()) return;
      done = true;
      complete.resolve();
    };
    if (list || count) {
      const had = hasOwned();
      if (list && !had) owned = list;
      ownedCount = count ?? ownedCount;
      if (!had && hasOwned()) console.log("Read your characters.");
      finish();
    }
    if (!result || records.has(result.mode)) return;

    if (result.mode === "abyss") {
      // The page loads the current and previous cycles separately.
      const cycle = new URL(response.url()).searchParams.get("schedule_type");
      if (cycle !== "1" && cycle !== "2") return;
      abyssCycles[cycle] = result.seasons;
      const { 1: current, 2: previous } = abyssCycles;
      if (!current || !previous) return;
      result = { mode: "abyss", seasons: [...current, ...previous] };
    }

    records.set(result.mode, result);
    received[result.mode].resolve();
    console.log(`Read ${titles[result.mode]}.`);
    finish();
  });

  try {
    const page = context.pages()[0] ?? (await context.newPage());
    console.log(
      "Sign in on HoYoLAB if prompted and select your Genshin account.",
    );
    console.log(
      "If a mode is still missing, open its details in the Battle Chronicle browser.",
    );

    const navigation = (async () => {
      try {
        await page.goto(chronicleUrl, { waitUntil: "commit" });
      } catch {
        if (!page.isClosed())
          console.log(
            "Open Battle Chronicle in the launched browser to continue.",
          );
      }
      const overviewUrl = page.url();
      for (const mode of ["abyss", "stygian", "theater"] as const) {
        if (page.isClosed()) break;
        if (!records.has(mode) && (await openMode(page, mode, overviewUrl))) {
          await Promise.race([
            received[mode].promise,
            delay(4_000, undefined, { signal: deadline.signal }),
          ]);
        }
      }
    })();
    const timeout = delay(5 * 60_000, undefined, { signal: deadline.signal });
    await Promise.race([
      complete.promise,
      closed.promise,
      timeout,
      navigation.then(() => complete.promise),
    ]);

    const missing = battleChronicleModes.filter((mode) => !records.has(mode));
    if (missing.length) {
      throw new Error(
        `No detailed response received for ${missing.map((mode) => titles[mode]).join(", ")}.`,
      );
    }
    if (!hasOwned()) {
      throw new Error("No complete character list received. Refresh again.");
    }
    const result = battleChronicleImportPayload({
      server: account?.server,
      refreshedAt: new Date().toISOString(),
      ownedCharacterIds: owned,
      ...Object.fromEntries(
        battleChronicleModes.map((mode) => [mode, records.get(mode)]),
      ),
    });
    await writeFile(output, `${JSON.stringify(result, null, 2)}\n`, {
      flag: "wx",
    });
    console.log("Saved the Battle Chronicle refresh.");
  } finally {
    deadline.abort();
    await context.close();
  }
}

const [output, ...extra] = process.argv.slice(2);
if (!output || extra.length) {
  console.error(
    "Usage: pnpm exec tsx refresh-battle-chronicle.ts <output.json>",
  );
  process.exitCode = 1;
} else {
  try {
    await refresh(output);
  } catch (error) {
    console.error(
      error instanceof Error
        ? error.message
        : "Could not refresh Battle Chronicle.",
    );
    process.exitCode = 1;
  }
}

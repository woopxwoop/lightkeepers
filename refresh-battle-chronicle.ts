import { lstatSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { chromium, type Page, type Response } from "@playwright/test";

import { battleChronicleCollector } from "#lib/boards/battle-chronicle-collector.js";
import { battleChronicleModes } from "#lib/boards/battle-chronicle.js";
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
type Mode = (typeof battleChronicleModes)[number];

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

async function openMode(page: Page, mode: Mode, overviewUrl: string) {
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
  const collected = battleChronicleCollector();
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
    const { restarted, read } = collected.add({
      url: response.url(),
      request: response.request().postData(),
      payload,
      receivedAt: new Date(),
    });
    if (restarted) {
      console.log("The Genshin account changed. Starting over for this one.");
    }
    if (read === "characters") {
      console.log("Read your characters.");
    } else if (read) {
      received[read].resolve();
      console.log(`Read ${titles[read]}.`);
    }
    if (collected.isComplete()) complete.resolve();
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
        if (!collected.has(mode) && (await openMode(page, mode, overviewUrl))) {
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

    const missing = collected.missing();
    if (missing.length) {
      throw new Error(
        `No detailed response received for ${missing.map((mode) => titles[mode]).join(", ")}.`,
      );
    }
    if (!collected.hasCharacters()) {
      throw new Error("No complete character list received. Refresh again.");
    }
    const result = collected.result();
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

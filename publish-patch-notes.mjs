/**
 * Publishes `patch-notes/*.md` as GitHub Releases and Discord messages.
 * Runs as the last job of deploy.yml. `--dry-run` only prints the plan.
 *
 * Each release ends in a hidden marker recording its Discord state:
 *   sending           written before posting. Left over, it means we can't tell
 *                     whether Discord got the message, so we never post again.
 *   failed            Discord refused the message; safe to retry.
 *   sent id=… hash=…  posted; later changes edit that message. No hash means
 *                     the edit is still owed.
 * A release with no marker predates this script and counts as posted.
 *
 * A note's clips (desktop cuts) are attached to its Discord message when it is
 * first posted. Edits keep them as they are: a clip that is changed, added or
 * removed later only changes on the site.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  isPatchNoteFilename,
  parsePatchNoteMarkdown,
  patchNoteClips,
  withoutClips,
} from "./src/lib/patch-notes/patch-notes.ts";

const SITE = "https://lightkeepers.moe";
/** Discord's error code for a message that no longer exists. */
const UNKNOWN_MESSAGE = 10008;
/** Discord's limit for each file. */
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MARKER_RE = /\s*<!-- discord:(\w+)((?: \w+=\w+)*) -->\s*$/;

/** @typedef {{ slug: string, title: string, date: string, summary: string, body: string }} Note */
/** @typedef {{ name: string, title: string, data: Buffer }} ClipFile */
/** @typedef {{ id: number, tag_name: string, name: string | null, body: string | null }} Release */

/** @param {Note} note */
export const tagFor = (note) => `patch-notes/${note.slug}`;

/** @param {Note} note */
export function releaseText(note) {
  return `${note.summary}\n\n${withoutClips(note.body)}\n\n---\nSite: ${SITE}/patch-notes/${note.slug}`;
}

/** @param {string | null} body */
export function readMarker(body) {
  const match = MARKER_RE.exec(body ?? "");
  if (!match) return null;
  return {
    state: match[1],
    id: / id=(\d+)/.exec(match[2])?.[1],
    hash: / hash=(\w+)/.exec(match[2])?.[1],
  };
}

/** @param {Note} note @param {string} marker */
export function withMarker(note, marker) {
  return `${releaseText(note)}\n\n<!-- discord:${marker} -->`;
}

/** Leaves clips out, since an edit never touches them. @param {Note} note */
export function noteHash(note) {
  const content = JSON.stringify([
    note.title,
    note.date,
    note.summary,
    withoutClips(note.body),
  ]);
  return createHash("sha256").update(content).digest("hex").slice(0, 16);
}

/** @param {string | null} text */
const normalize = (text) => (text ?? "").replace(/\r\n/g, "\n").trim();

/**
 * What a note needs, given its release (if any).
 * @param {Note} note
 * @param {Release | undefined} release
 * @returns {"create" | "retry" | "edit" | "update-release" | "unclear" | "none"}
 */
export function planNote(note, release) {
  if (!release) return "create";
  const marker = readMarker(release.body);
  if (!marker) {
    const same =
      release.name === note.title &&
      normalize(release.body) === normalize(releaseText(note));
    return same ? "none" : "update-release";
  }
  if (marker.state === "failed") return "retry";
  if (marker.state === "sent" && marker.id) {
    return marker.hash === noteHash(note) ? "none" : "edit";
  }
  return "unclear";
}

/**
 * @param {Note[]} notes
 * @param {{
 *   github: ReturnType<typeof githubClient>,
 *   discord: ReturnType<typeof discordClient>,
 *   clipFiles: (note: Note) => ClipFile[],
 *   log?: (line: string) => void,
 * }} clients
 * @returns {Promise<string[]>} problems that need a person or another run
 */
export async function publishNotes(
  notes,
  { github, discord, clipFiles, log = console.log },
) {
  const releases = new Map(
    (await github.list()).map((release) => [release.tag_name, release]),
  );
  /** @type {string[]} */
  const problems = [];

  for (const note of notes) {
    const tag = tagFor(note);
    const release = releases.get(tag);
    const plan = planNote(note, release);
    log(`${tag}: ${plan}`);
    try {
      const problem = await runPlan(plan, note, release, {
        github,
        discord,
        clipFiles,
      });
      if (problem) problems.push(`${tag}: ${problem}`);
    } catch (err) {
      problems.push(`${tag}: ${err instanceof Error ? err.message : err}`);
    }
  }
  return problems;
}

/**
 * @param {ReturnType<typeof planNote>} plan
 * @param {Note} note
 * @param {Release | undefined} release
 * @param {Omit<Parameters<typeof publishNotes>[1], "log">} clients
 * @returns {Promise<string | undefined>} what went wrong, if anything
 */
async function runPlan(plan, note, release, { github, discord, clipFiles }) {
  if (plan === "none") return;

  if (plan === "unclear") {
    return (
      "an earlier run may or may not have posted this, so it was not posted again. " +
      "Check the Discord channel, then edit the end of the GitHub release: " +
      "if the message is there, change the `<!-- discord:… -->` line to " +
      "`<!-- discord:sent id=MESSAGE_ID -->` (right-click it, Copy Message ID); " +
      "if not, change it to `<!-- discord:failed -->`. Then re-run this job."
    );
  }

  if (plan === "create" || plan === "retry") {
    // First: a missing or oversized clip throws here, with nothing changed.
    const files = clipFiles(note);
    // Must be saved before posting. Creating a tag that exists fails, so this
    // also stops a second run from posting the same note.
    const sending = withMarker(note, "sending");
    const { id } = release
      ? await github.update(release.id, note.title, sending)
      : await github.create(tagFor(note), note.title, sending);

    const result = await discord.post(note, files);
    if (result.status === "unclear") {
      return `${result.detail}. Discord may have posted it, so it will not be retried. Check the channel.`;
    }
    if (result.status === "rejected") {
      await github.update(id, note.title, withMarker(note, "failed"));
      return `${result.detail}. Nothing was posted; the next run will retry.`;
    }
    await github.update(
      id,
      note.title,
      withMarker(note, `sent id=${result.id} hash=${noteHash(note)}`),
    );
    return;
  }

  if (!release) throw new Error(`${plan} needs a release`);

  if (plan === "update-release") {
    await github.update(release.id, note.title, releaseText(note));
    return;
  }

  // GitHub's text doesn't wait for Discord. Until the edit works the marker
  // has no hash, which makes the next run try it again.
  const id = /** @type {string} */ (readMarker(release.body)?.id);
  const edited = await discord.edit(id, note);
  if (!edited.ok) {
    await github.update(
      release.id,
      note.title,
      withMarker(note, `sent id=${id}`),
    );
    return `${edited.detail}. The next run will retry the edit.`;
  }
  await github.update(
    release.id,
    note.title,
    withMarker(note, `sent id=${id} hash=${noteHash(note)}`),
  );
}

/** @param {string} repo `owner/name` @param {string} sha commit to tag */
export function githubClient(repo, sha) {
  /** @param {string[]} args @param {object} [input] */
  const api = (args, input) =>
    JSON.parse(
      execFileSync("gh", ["api", ...args, ...(input ? ["--input", "-"] : [])], {
        input: input && JSON.stringify(input),
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        timeout: 60_000,
      }),
    );
  return {
    /** @returns {Promise<Release[]>} */
    list: async () =>
      api([
        "--paginate",
        "--slurp",
        `repos/${repo}/releases?per_page=100`,
      ]).flat(),
    /** @param {string} tag @param {string} name @param {string} body @returns {Promise<{ id: number }>} */
    create: async (tag, name, body) =>
      api([`repos/${repo}/releases`], {
        tag_name: tag,
        target_commitish: sha,
        name,
        body,
      }),
    /** @param {number} id @param {string} name @param {string} body @returns {Promise<{ id: number }>} */
    update: async (id, name, body) =>
      api(["-X", "PATCH", `repos/${repo}/releases/${id}`], { name, body }),
  };
}

/** @param {string} webhook @param {string} repo @param {typeof fetch} [fetchFn] */
export function discordClient(webhook, repo, fetchFn = fetch) {
  /**
   * @param {string} method @param {string} path
   * @param {{ payload?: object, files?: ClipFile[] }} [content]
   */
  const send = (method, path, { payload, files = [] } = {}) => {
    const url = new URL(webhook);
    url.pathname += path;
    url.searchParams.set("wait", "true");
    // Cloudflare in front of Discord blocks some default user agents.
    /** @type {Record<string, string>} */
    const headers = { "User-Agent": "lightkeepers-patch-notes/1.0" };
    /** @type {string | FormData | undefined} */
    let body;
    if (files.length) {
      // fetch sets the multipart Content-Type itself, with its boundary.
      body = new FormData();
      const attachments = files.map(({ name, title }, id) => ({
        id,
        filename: name,
        description: title,
      }));
      body.set("payload_json", JSON.stringify({ ...payload, attachments }));
      for (const [i, { name, data }] of files.entries()) {
        const file = new Blob([new Uint8Array(data)], { type: "video/mp4" });
        body.set(`files[${i}]`, file, name);
      }
    } else if (payload) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(payload);
    }
    return fetchFn(url, {
      method,
      headers,
      body,
      // A timed out post is never retried, so give uploads plenty of time.
      signal: AbortSignal.timeout(files.length ? 120_000 : 20_000),
    });
  };

  /**
   * Someone deleted the message: leave it deleted. Any other 404 (a deleted
   * webhook, say) is not proof of that.
   * @param {Response} res
   */
  const messageGone = async (res) =>
    res.status === 404 && (await res.json())?.code === UNKNOWN_MESSAGE;

  return {
    /**
     * @param {Note} note @param {ClipFile[]} [files]
     * @returns {Promise<{ status: "sent", id: string } | { status: "rejected" | "unclear", detail: string }>}
     */
    async post(note, files) {
      try {
        const res = await send("POST", "", {
          payload: { embeds: [embedFor(note, repo)] },
          files,
        });
        if (res.ok) {
          const id = (await res.json())?.id;
          if (/^\d+$/.test(id)) return { status: "sent", id };
          return {
            status: "unclear",
            detail: "Discord replied without a message id",
          };
        }
        // Only a 4xx proves nothing was posted; 408 is a timeout.
        const refused =
          res.status >= 400 && res.status < 500 && res.status !== 408;
        return {
          status: refused ? "rejected" : "unclear",
          detail: `Discord returned HTTP ${res.status}`,
        };
      } catch (err) {
        return { status: "unclear", detail: `Discord post failed (${err})` };
      }
    },
    /**
     * @param {string} id @param {Note} note
     * @returns {Promise<{ ok: true } | { ok: false, detail: string }>}
     */
    async edit(id, note) {
      try {
        const path = `/messages/${id}`;
        /** @type {{ embeds: object[], attachments?: { id: string }[] }} */
        const payload = { embeds: [embedFor(note, repo)] };
        if (patchNoteClips(note.body).length) {
          // Discord removes attachments an edit doesn't list.
          const current = await send("GET", path);
          if (await messageGone(current)) return { ok: true };
          const attachments = current.ok && (await current.json())?.attachments;
          if (!Array.isArray(attachments)) {
            const detail = `Discord returned HTTP ${current.status} for the message to edit`;
            return { ok: false, detail };
          }
          payload.attachments = attachments.map(({ id }) => ({ id }));
        }
        const res = await send("PATCH", path, { payload });
        if (res.ok || (await messageGone(res))) return { ok: true };
        return {
          ok: false,
          detail: `Discord edit returned HTTP ${res.status}`,
        };
      } catch (err) {
        return { ok: false, detail: `Discord edit failed (${err})` };
      }
    },
  };
}

/** @param {Note} note @param {string} repo */
function embedFor(note, repo) {
  const siteUrl = `${SITE}/patch-notes/${note.slug}`;
  const releaseUrl = `https://github.com/${repo}/releases/tag/${encodeURIComponent(tagFor(note))}`;
  return {
    title: note.title,
    description: note.summary,
    url: siteUrl,
    color: 0xc9a227,
    fields: [
      { name: "Date", value: note.date, inline: true },
      {
        name: "Links",
        value: `[Site](${siteUrl}) · [GitHub](${releaseUrl})`,
        inline: false,
      },
    ],
  };
}

/** Oldest first. @param {string} dir */
export function readNotes(dir) {
  return readdirSync(dir)
    .filter(isPatchNoteFilename)
    .sort()
    .map((file) =>
      parsePatchNoteMarkdown(file, readFileSync(join(dir, file), "utf8")),
    );
}

/**
 * The desktop cuts of a note's clips. Throws if one can't be sent.
 * @param {string} dir @returns {(note: Note) => ClipFile[]}
 */
export const clipReader = (dir) => (note) =>
  patchNoteClips(note.body).map(({ name, title }) => {
    const file = `${name}-wide.mp4`;
    const data = readFileSync(join(dir, file));
    if (data.length > MAX_FILE_BYTES)
      throw new Error(`${file} is over Discord's 20 MiB limit`);
    return { name: file, title, data };
  });

async function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  if (!repo) throw new Error("GITHUB_REPOSITORY is not set");
  const github = githubClient(repo, process.env.GITHUB_SHA ?? "main");
  const notes = readNotes(join(import.meta.dirname, "patch-notes"));

  if (process.argv.includes("--dry-run")) {
    const releases = await github.list();
    for (const note of notes) {
      const release = releases.find((r) => r.tag_name === tagFor(note));
      console.log(`${tagFor(note)}: ${planNote(note, release)}`);
    }
    return;
  }

  const webhook = process.env.DISCORD_PATCH_WEBHOOK_URL?.trim();
  if (!webhook) throw new Error("DISCORD_PATCH_WEBHOOK_URL is not set");
  const problems = await publishNotes(notes, {
    github,
    discord: discordClient(webhook, repo),
    clipFiles: clipReader(join(import.meta.dirname, "patch-notes", "clips")),
  });
  for (const problem of problems) console.log(`::error::${problem}`);
  if (problems.length) process.exitCode = 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}

import type { Page } from "@playwright/test";
import type { PullHistory } from "../src/lib/pulls/pull-history";
import type { Pull, PullBatch, WishBanner } from "../src/lib/pulls/pull";

/** Made-up pulls. No real account's. */
export type FiveStar = {
  itemId: string;
  /** Pulls it took. */
  pity: number;
  /** Day it was pulled. */
  day: string;
};

const FILLER = "11301";

/** Every pull behind these 5-stars (oldest first), then `since` more. */
export function pullsFor(
  banner: WishBanner,
  fives: FiveStar[],
  since: number,
): Pull[] {
  const last = fives.at(-1)?.day ?? "2026-12-01";
  const rows = [...fives, { itemId: FILLER, pity: since, day: last }];
  return rows.flatMap(({ itemId, pity, day }, r) =>
    Array.from({ length: pity }, (_, i): Pull => {
      const five = r < fives.length && i === pity - 1;
      const second = Date.parse(`${day}T00:00:00Z`) / 1000 + r * 100 + i;
      return {
        // The banner keeps IDs apart when two are pulled on the same day.
        id: `${second}${banner}000000`,
        banner,
        itemId: five ? itemId : FILLER,
        rank: five ? 5 : 3,
        time: new Date(second * 1000)
          .toISOString()
          .slice(0, 19)
          .replace("T", " "),
      };
    }),
  );
}

/** A UIGF 4.1 file, as a tracker writes it. */
export function wishFile(accounts: PullBatch[], name = "wishes.json") {
  const ZONES: Record<string, number> = { "6": -5, "7": 1 };
  const document = {
    info: { version: "v4.1", export_app: "test" },
    hk4e: accounts.map(({ uid, pulls }) => ({
      uid,
      timezone: ZONES[uid.at(-9) ?? ""] ?? 8,
      list: pulls.map((pull) => ({
        uigf_gacha_type: pull.banner,
        gacha_type: pull.banner,
        item_id: pull.itemId,
        rank_type: String(pull.rank),
        time: pull.time,
        id: pull.id,
      })),
    })),
  };
  return {
    name,
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(document)),
  };
}

/**
 * `/api/pulls` and the session in memory, shared by every page given it. A
 * plain stand-in for the server's merge, which Playwright can't import.
 */
export class PullServer {
  /** Who is signed in, or null. */
  user: string | null = "u1";
  readonly saved = new Map<string, PullHistory[]>();
  /** Status to answer the next saves or loads with, instead of doing them. */
  failSave = 0;
  failLoad = 0;
  failRemove = 0;
  posts = 0;

  /** How many pulls were new, or null when they disagree with the saved ones. */
  save(user: string, { uid, pulls }: PullBatch): number | null {
    const mine = this.saved.get(user) ?? [];
    const known = mine.find((history) => history.uid === uid);
    const byId = new Map(known?.pulls.map((pull) => [pull.id, pull]));
    if (pulls.some((p) => (byId.get(p.id) ?? p).itemId !== p.itemId)) {
      return null;
    }
    const before = byId.size;
    for (const pull of pulls) byId.set(pull.id, pull);
    const sorted = [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
    const reads = [...new Set(pulls.map((pull) => pull.banner))].map(
      (banner) => {
        const ids = pulls.filter((p) => p.banner === banner).map((p) => p.id);
        ids.sort();
        return {
          banner,
          first: ids[0],
          last: ids[ids.length - 1],
          count: ids.length,
        };
      },
    );
    const history = {
      uid,
      pulls: sorted,
      reads: [...(known?.reads ?? []), ...reads],
    };
    const others = mine.filter((other) => other !== known);
    this.saved.set(
      user,
      [...others, history].sort((a, b) => a.uid.localeCompare(b.uid)),
    );
    return byId.size - before;
  }

  async attach(page: Page): Promise<void> {
    await page.route("**/api/auth/get-session*", (route) =>
      route.fulfill({
        json: this.user && {
          user: { id: this.user, name: "Test", email: "test@example.com" },
          session: { id: `s-${this.user}`, userId: this.user },
        },
      }),
    );
    await page.route("**/api/calculator-goals", (route) =>
      route.fulfill({ json: { account: this.user, rev: null, goals: null } }),
    );
    // Every test shares the server's 60 requests a minute. Real ones from here
    // would leave too few for tests that need the server.
    await page.route("**/api/audit-ignored", (route) =>
      route.fulfill({ status: 401, json: {} }),
    );
    await page.route("**/api/pulls", (route) => {
      const request = route.request();
      if (!this.user) return route.fulfill({ status: 401 });
      if (request.method() === "GET") {
        if (this.failLoad) return route.fulfill({ status: this.failLoad });
        const histories = this.saved.get(this.user) ?? [];
        return route.fulfill({ json: { account: this.user, histories } });
      }
      if (request.method() === "DELETE") {
        if (this.failRemove) return route.fulfill({ status: this.failRemove });
        const { account, uid } = request.postDataJSON() as {
          account: string;
          uid: string;
        };
        if (account !== this.user) return route.fulfill({ status: 403 });
        const mine = this.saved.get(account) ?? [];
        this.saved.set(
          account,
          mine.filter((history) => history.uid !== uid),
        );
        return route.fulfill({ json: { ok: true } });
      }
      this.posts++;
      if (this.failSave) return route.fulfill({ status: this.failSave });
      const { account, uid, pulls } = request.postDataJSON() as PullBatch & {
        account: string;
      };
      if (account !== this.user) return route.fulfill({ status: 403 });
      const added = this.save(this.user, { uid, pulls });
      return added === null
        ? route.fulfill({ status: 409 })
        : route.fulfill({ json: { ok: true, added } });
    });
  }
}

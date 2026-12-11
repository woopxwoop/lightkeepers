/**
 * Pure shaping for the character Analytics tab: headline numbers, team
 * history (teammates lined up in fixed columns) and clears per Stygian boss.
 * The panel only renders what these return.
 */

type UsagePoint = {
  version_number: number;
  version_name: string | null;
  usage_rate: number | null;
  ownership_rate: number | null;
};

type TeamByVersion = {
  version_number: number;
  team_key: string | null;
  members: string[] | null;
  usage_rate: number | null;
};

type BossClearRow = {
  version_number: number;
  version_name: string | null;
  slot_index: number;
  enemy_id: number | null;
  enemy_name: string | null;
  asset: string | null;
  clears: number | null;
};

/**
 * Short version label for tight columns: Abyss names carry the phase
 * ("v6.6(Phase II)"), shortened to "v6.6 II".
 */
export function versionLabel(p: {
  version_name: string | null;
  version_number: number;
}): string {
  const name = p.version_name?.trim();
  if (!name) return `v${p.version_number}`;
  return name.replace(/\s*\(\s*Phase\s+([IVX]+)\s*\)\s*$/i, " $1");
}

const rate = (v: number | null | undefined): number =>
  typeof v === "number" && Number.isFinite(v) ? v : 0;

// ── Headline ────────────────────────────────────────────────────────────────

export type UsageExtreme = { index: number; rate: number; label: string };

export type UsageHeadline = {
  now: number;
  /** Change from the previous version, in points; null with one version. */
  delta: number | null;
  ownership: number;
  peak: UsageExtreme;
  low: UsageExtreme;
};

/** Points must be oldest first, as the analytics API returns them. */
export function usageHeadline(points: UsagePoint[]): UsageHeadline | null {
  if (points.length === 0) return null;
  const last = points.length - 1;
  const extreme = (pick: (a: number, b: number) => boolean): UsageExtreme => {
    let index = 0;
    for (let i = 1; i < points.length; i++) {
      if (pick(rate(points[i]!.usage_rate), rate(points[index]!.usage_rate)))
        index = i;
    }
    return {
      index,
      rate: rate(points[index]!.usage_rate),
      label: versionLabel(points[index]!),
    };
  };
  return {
    now: rate(points[last]!.usage_rate),
    delta:
      last > 0
        ? rate(points[last]!.usage_rate) - rate(points[last - 1]!.usage_rate)
        : null,
    ownership: rate(points[last]!.ownership_rate),
    // Ties go to the latest version: "peaked in v7.2" beats an older tie.
    peak: extreme((a, b) => a >= b),
    low: extreme((a, b) => a <= b),
  };
}

// ── Team history ────────────────────────────────────────────────────────────

export type TeamHistoryRow = {
  key: string;
  /** Teammates (the character removed), one per column; null = empty slot. */
  teammates: (string | null)[];
  /** One cell per column version; null = not in her top teams that version. */
  cells: (number | null)[];
};

export type TeamHistory = {
  versions: { version_number: number; label: string }[];
  rows: TeamHistoryRow[];
};

export const TEAM_HISTORY_VERSIONS = 6;
export const TEAM_HISTORY_ROWS = 8;

/**
 * Her teams over the last few versions. A team is the same team across
 * versions when it has the same members. Rows are ranked by total
 * usage across the window, so teams that lasted outrank one-version spikes;
 * ties go to the newer team.
 */
export function teamHistory(
  teams: TeamByVersion[],
  usage: UsagePoint[],
  nameId: string,
  versionCount = TEAM_HISTORY_VERSIONS,
  rowLimit = TEAM_HISTORY_ROWS,
): TeamHistory {
  const versions = usage
    .slice(-versionCount)
    .map((p) => ({ version_number: p.version_number, label: versionLabel(p) }));
  const column = new Map(versions.map((v, i) => [v.version_number, i]));

  const byTeam = new Map<string, { mates: string[]; cells: (number | null)[] }>();
  for (const team of teams) {
    const col = column.get(team.version_number);
    if (col === undefined) continue;
    const members = team.members ?? [];
    const key = [...members].sort().join("|");
    let entry = byTeam.get(key);
    if (!entry) {
      entry = {
        mates: members.filter((m) => m !== nameId),
        cells: versions.map(() => null),
      };
      byTeam.set(key, entry);
    }
    entry.cells[col] = rate(team.usage_rate);
  }

  const ranked = [...byTeam.entries()]
    .sort(
      ([, a], [, b]) =>
        windowTotal(b.cells) - windowTotal(a.cells) ||
        compareLatestFirst(a.cells, b.cells),
    )
    .slice(0, rowLimit);

  const width = Math.max(0, ...ranked.map(([, t]) => t.mates.length));
  const lined = lineUpTeammates(
    ranked.map(([, t]) => t.mates),
    width,
  );
  return {
    versions,
    rows: ranked.map(([key, t], i) => ({
      key,
      teammates: lined[i]!,
      cells: t.cells,
    })),
  };
}

const windowTotal = (cells: (number | null)[]) =>
  cells.reduce<number>((sum, v) => sum + (v ?? 0), 0);

/** Higher usage in the newest version first; ties fall to older versions. */
function compareLatestFirst(a: (number | null)[], b: (number | null)[]) {
  for (let i = a.length - 1; i >= 0; i--) {
    const d = (b[i] ?? -1) - (a[i] ?? -1);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Give every teammate a home column so the same face sits in the same column
 * on each row. Most frequent first; each takes the column where the fewest
 * of its already-placed teammates sit. A row where two people want the same
 * column puts the later one in a free slot, for that row only.
 */
export function lineUpTeammates(
  rows: string[][],
  width: number,
): (string | null)[][] {
  const freq = new Map<string, number>();
  for (const row of rows)
    for (const k of row) freq.set(k, (freq.get(k) ?? 0) + 1);

  const home = new Map<string, number>();
  const order = [...freq.keys()].sort(
    (a, b) => freq.get(b)! - freq.get(a)! || a.localeCompare(b),
  );
  for (const k of order) {
    const clash = Array.from({ length: width }, () => 0);
    for (const row of rows) {
      if (!row.includes(k)) continue;
      for (const o of row) {
        const h = home.get(o);
        if (h !== undefined) clash[h]! += 1;
      }
    }
    home.set(k, clash.indexOf(Math.min(...clash)));
  }

  return rows.map((row) => {
    const slots: (string | null)[] = Array.from({ length: width }, () => null);
    const rest: string[] = [];
    for (const k of row) {
      const h = home.get(k)!;
      if (slots[h] == null) slots[h] = k;
      else rest.push(k);
    }
    for (const k of rest) slots[slots.indexOf(null)] = k;
    return slots;
  });
}

// ── Where she's used (Stygian bosses) ───────────────────────────────────────

export type BossClears = {
  enemyId: number;
  name: string;
  asset: string | null;
  /** Clears on this boss that included her. */
  clears: number;
  /** Share of her clears in this list that were on this boss, 0–100. */
  share: number;
  /** Versions this boss appeared in (all-versions view). */
  versions: number;
};

export type BossClearsView = {
  latestLabel: string | null;
  latest: BossClears[];
  allTime: BossClears[];
};

/**
 * Where players put her: each boss's share of her clears, for the newest
 * version and over every version. A player can field her against only one
 * boss per run, so this shows placement, not strength; shares in a list add
 * up to 100.
 */
export function bossClearsView(rows: BossClearRow[]): BossClearsView {
  const valid = rows.filter((r) => r.enemy_id != null);
  const latestVersion = Math.max(
    -Infinity,
    ...valid.map((r) => r.version_number),
  );
  const latestRows = valid.filter((r) => r.version_number === latestVersion);
  return {
    latestLabel: latestRows[0] ? versionLabel(latestRows[0]) : null,
    latest: rankBosses(latestRows),
    allTime: rankBosses(valid),
  };
}

function rankBosses(rows: BossClearRow[]): BossClears[] {
  const byEnemy = new Map<number, BossClears>();
  for (const r of rows) {
    const id = r.enemy_id!;
    const entry = byEnemy.get(id) ?? {
      enemyId: id,
      name: r.enemy_name?.trim() || `Boss ${id}`,
      asset: r.asset,
      clears: 0,
      share: 0,
      versions: 0,
    };
    entry.clears += rate(r.clears);
    entry.versions += 1;
    byEnemy.set(id, entry);
  }
  const list = [...byEnemy.values()].filter((b) => b.clears > 0);
  const total = list.reduce((sum, b) => sum + b.clears, 0);
  for (const b of list) b.share = total > 0 ? (b.clears / total) * 100 : 0;
  return list.sort(
    (a, b) => b.clears - a.clears || a.name.localeCompare(b.name),
  );
}

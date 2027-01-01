import type { Heard } from "./goal-queue.ts";

/** What the site's last answer for this account says about reaching it. */
export type Reach = {
  /** It answered last time. */
  online: boolean;
  /** It didn't answer last time. Before the first try, neither is true. */
  offline: boolean;
  /** When the goals shown were read, in Unix seconds. Older apps don't say. */
  readAt: number | null;
};

export const UNTRIED: Reach = { online: false, offline: false, readAt: null };

/** Null goals without being offline mean they are still loading, which answers nothing. */
export const answers = ({ goals, offline }: Pick<Heard, "goals" | "offline">) =>
  !!goals || offline;

export function reach(
  before: Reach,
  heard: Pick<Heard, "goals" | "offline"> & { read_at?: number | null },
): Reach {
  if (!answers(heard)) return before;
  return {
    online: !heard.offline,
    offline: heard.offline,
    readAt: heard.read_at || null,
  };
}

/** "11:16 PM", with the date if that wasn't today. */
export function clock(seconds: number, now: number): string {
  const at = new Date(seconds * 1000);
  const time = { hour: "numeric", minute: "2-digit" } as const;
  return at.toDateString() === new Date(now).toDateString()
    ? at.toLocaleTimeString(undefined, time)
    : at.toLocaleString(undefined, { month: "short", day: "numeric", ...time });
}

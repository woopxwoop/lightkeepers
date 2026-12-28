/**
 * The one rule for what a game UID looks like, and which server it is on. It
 * can't tell whether the account exists or whose it is.
 */

export type UidServer = {
  name: string;
  /** Hours from UTC. The game's history is in this time. */
  offset: number;
};

const CHINA: UidServer = { name: "China", offset: 8 };

/**
 * By the ninth digit from the end, because ten-digit UIDs (18xxxxxxxx on Asia)
 * put a digit in front. From
 * https://genshin-impact.fandom.com/wiki/UID and genshin.py. Both leave out 4,
 * but Snap Hutao counts it as China, so it is allowed. 0 is only used on the
 * developer's own servers.
 */
const SERVERS: Readonly<Record<string, UidServer>> = {
  "1": CHINA,
  "2": CHINA,
  "3": CHINA,
  "4": CHINA,
  "5": CHINA,
  "6": { name: "America", offset: -5 },
  "7": { name: "Europe", offset: 1 },
  "8": { name: "Asia", offset: 8 },
  "9": { name: "TW/HK/MO", offset: 8 },
};

/**
 * Nine digits, or ten on newer accounts, with a real server digit. Any first
 * digit is allowed on ten, because which ones exist grows with new accounts.
 */
export function isUid(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]?[1-9]\d{8}$/.test(value);
}

/** The server of a UID that passed `isUid`. */
export function uidServer(uid: string): UidServer {
  const server = SERVERS[uid.at(-9) ?? ""];
  if (!server) throw new Error("Not a UID");
  return server;
}

/** What is wrong with a typed UID, or null when `isUid` takes it. */
export function uidProblem(typed: string): string | null {
  const uid = typed.trim();
  const valid: boolean = isUid(uid);
  if (valid) return null;
  if (/[^0-9]/.test(uid)) return "Use digits only.";
  if (uid.startsWith("0")) return "A UID can't start with 0.";
  if (uid.length < 9 || uid.length > 10) return "A UID has 9 or 10 digits.";
  return "No server uses this UID.";
}

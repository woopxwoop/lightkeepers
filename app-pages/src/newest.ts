/**
 * Reads something again and again, and shows only what still counts: the
 * newest read, and nothing asked for before `clear`, such as an earlier
 * account's. A failed read keeps what was there, and so does an equal answer.
 */
export type State<T> = { data: T | null; loading: boolean; failed: boolean };

const idOf = (row: unknown) => (row as { id?: unknown } | null | undefined)?.id;

/** `next`, but the same object as `old` wherever they are equal, so nothing there is drawn again. Plain JSON. */
export function keep<T>(old: unknown, next: T): T {
  if (typeof old !== "object" || typeof next !== "object" || !old || !next) return next;
  if (Array.isArray(old) !== Array.isArray(next)) return next;
  const was = old as Record<string, unknown>;
  const now = next as Record<string, unknown>;
  // A row that moved is still the same row.
  const rows = Array.isArray(old) ? new Map(old.map((row) => [idOf(row), row])) : null;
  const keys = Object.keys(now);
  let same = keys.length === Object.keys(was).length;
  for (const key of keys) {
    const id = idOf(now[key]);
    now[key] = keep(rows && id !== idOf(was[key]) ? rows.get(id) : was[key], now[key]);
    same &&= key in was && now[key] === was[key];
  }
  return same ? (old as T) : next;
}

export class Newest<T> {
  #asked = 0;
  #state: State<T> = { data: null, loading: false, failed: false };
  #at = -Infinity;
  readonly #read: () => Promise<T>;
  readonly #show: (state: State<T>) => void;

  constructor(read: () => Promise<T>, show: (state: State<T>) => void) {
    this.#read = read;
    this.#show = show;
  }

  #set(state: Partial<State<T>>) {
    this.#state = { ...this.#state, ...state };
    this.#show(this.#state);
  }

  /** Reads unless one is running, or the last worked less than `age` ago. */
  async want(age: number, now = Date.now()) {
    const { loading, failed } = this.#state;
    if (loading || (!failed && now - this.#at < age)) return;
    await this.load(now);
  }

  async load(now = Date.now()) {
    const asked = ++this.#asked;
    this.#at = now;
    this.#set({ loading: true });
    try {
      const data = await this.#read();
      if (asked === this.#asked) this.#set({ data: keep(this.#state.data, data), loading: false, failed: false });
    } catch {
      if (asked === this.#asked) this.#set({ loading: false, failed: true });
    }
  }

  clear() {
    this.#asked++;
    this.#at = -Infinity;
    this.#set({ data: null, loading: false, failed: false });
  }
}

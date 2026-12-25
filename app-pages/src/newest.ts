/**
 * Reads something again and again, and shows only what still counts: the
 * newest read, and nothing asked for before `clear`, such as an earlier
 * account's. A failed read keeps what was there.
 */
export type State<T> = { data: T | null; loading: boolean; failed: boolean };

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
      if (asked === this.#asked) this.#set({ data, loading: false, failed: false });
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

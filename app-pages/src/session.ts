/** What the shell knows of the account. It gives this to `see`. */
export type View = {
  has_key: boolean;
  outdated?: boolean;
  /** The game account confirmed for the key. Changes before its roster is uploaded. */
  uid: number | null;
  /** The last login, and when it was uploaded. */
  roster: { uid?: number | null; synced_at: number | null } | null;
  status?: { kind: string };
};

/** Something the pages show from the site, only in memory. */
export type Source = {
  readonly state: { readonly data: unknown; readonly loading: boolean; readonly failed: boolean };
  /** Its page came into view. */
  visit(): void;
  /** Reads again, whatever is being read. */
  load(): unknown;
  clear(): void;
};

/**
 * Whose data the pages may show. Forgets everything when the account changes, and
 * reads nothing while the site still has the last account's roster.
 */
export class Session {
  #sources = new Set<Source>();
  /** Read before its page was opened. */
  #ahead: Source | null = null;
  #connected = false;
  #account = "";
  #synced: number | null = null;
  /** The account changed, and its own roster isn't on the site yet. */
  #replacing = false;
  #uploading = false;

  /** Every read of the player's data goes through this. */
  read = async <T>(ask: () => Promise<T>): Promise<T> => {
    if (this.#replacing)
      throw new Error("The site has another account's data.");
    return ask();
  };

  /** Whether reading now would only give the last account's data. */
  get #waits() {
    return !this.#connected || (this.#replacing && this.#uploading);
  }

  see({ has_key, uid, roster, status }: View) {
    const synced = roster?.synced_at ?? null;
    // An upload without a known UID replaces the roster too.
    const nameless = synced !== null && roster?.uid === null;
    const account = has_key ? (nameless ? "unknown" : String(uid)) : "";
    const before = [
      this.#account,
      this.#synced,
      this.#replacing,
      this.#waits,
    ].join();

    const switched = account !== this.#account;
    const uploaded = synced !== null && synced !== this.#synced;
    // The app names the new account when its upload starts, not when it is done.
    if (uploaded) this.#replacing = false;
    else if (switched) this.#replacing = has_key && !!this.#account;
    this.#uploading = status?.kind === "uploading";
    this.#connected = has_key;
    this.#account = account;
    this.#synced = synced;

    if (switched) for (const source of this.#sources) source.clear();
    if (
      before !==
      [this.#account, this.#synced, this.#replacing, this.#waits].join()
    ) {
      this.#load();
      // Nobody looks at it yet, so an upload doesn't read it again. A read from
      // before the upload won't do for the first visit, though.
      const ahead = this.#ahead;
      if (ahead && !this.#sources.has(ahead) && (switched || ahead.state.loading)) ahead.clear();
      if (!ahead?.state.data) this.#ahead = null;
    }
  }

  /** Keeps it up to date from now on. */
  add(source: Source) {
    this.#sources.add(source);
  }

  /** Reads it before its page is opened, once for each account. A visit takes over from there. */
  ahead(source: Source) {
    if (this.#ahead || this.#waits || this.#replacing) return;
    // A visit came first. If it failed, its message stays until the player tries again.
    if (source.state.data || source.state.failed) return;
    this.#ahead = source;
    source.visit();
  }

  watches(source: Source) {
    return this.#sources.has(source);
  }

  look(source: Source) {
    this.add(source);
    if (!this.#waits) source.visit();
  }

  /** The site is back. */
  retry() {
    this.#load(({ state }) => state.failed);
  }

  #load(which: (source: Source) => boolean = () => true) {
    if (this.#waits) return;
    for (const source of this.#sources) if (which(source)) void source.load();
  }
}
export const session = new Session();

import type { Builds, Characters } from "./characters.ts";
import { Newest, type State } from "./newest.ts";
import { tauri } from "./tauri.ts";

const { invoke } = tauri.core;
const HOUR = 3_600_000;

/** The characters and their builds, from the site. Only in memory. */
class People {
  state = $state.raw<State<Characters>>({ data: null, loading: false, failed: false });
  /** By goal item. Null data that loaded means the site has none. */
  builds = $state.raw<Record<string, State<{ builds: Builds | null }>>>({});
  #characters = new Newest(
    () => invoke<Characters>("characters"),
    (state) => (this.state = state),
  );
  #reads: Record<string, Newest<{ builds: Builds | null }>> = {};
  /**
   * The same as `builds`, but not watched. `want` runs in an effect: reading
   * `builds` there would run it again on every change, and so read forever.
   */
  #builds: typeof this.builds = {};

  load() {
    return this.#characters.load();
  }
  /** Reads the characters, unless they were read lately. */
  wantAll() {
    void this.#characters.want(HOUR);
  }
  /** Another account, or none. Builds are the same for everyone. */
  clear() {
    this.#characters.clear();
  }

  /** Reads a character's builds, unless they were read lately. */
  want(id: string) {
    this.#reads[id] ??= new Newest(
      async () => ({ builds: await invoke<Builds | null>("character_builds", { id }) }),
      (state) => (this.builds = this.#builds = { ...this.#builds, [id]: state }),
    );
    void this.#reads[id].want(HOUR);
  }
}
export const people = new People();

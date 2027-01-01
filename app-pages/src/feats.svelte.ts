import type { Achievements } from "./achievements.ts";
import { Newest, type State } from "./newest.ts";
import { session } from "./session.ts";
import { tauri } from "./tauri.ts";

/** What the site has. Null achievements when none were ever uploaded. */
type Answer = { achievements: Achievements | null };

/** The player's achievements, from the site. Only in memory. */
class Feats {
  state = $state.raw<State<Answer>>({ data: null, loading: false, failed: false });
  #newest = new Newest(
    () => session.read(() => tauri.core.invoke<Answer>("achievements")),
    (state) => (this.state = state),
  );

  load() {
    return this.#newest.load();
  }
  visit() {
    void this.#newest.want(0);
  }
  /** Another account, or none. */
  clear() {
    this.#newest.clear();
  }
}
export const feats = new Feats();

import { Boards, type Answer, type Picks, type State } from "./endgame.ts";
import { tauri } from "../tauri.ts";

const HOUR = 3_600_000;

/** The endgame teams, from the site. Only in memory. */
class EndgameTeams {
  state = $state.raw<State>({
    data: null,
    loading: false,
    failed: false,
    busy: { abyss: false, stygian: false },
    stuck: null,
  });
  #at = 0;
  #boards = new Boards(
    (picks) =>
      tauri.core.invoke<Answer>("endgame", {
        utcOffset: -new Date().getTimezoneOffset() / 60,
        picks,
      }),
    (state) => (this.state = state),
  );

  load() {
    this.#at = Date.now();
    return this.#boards.load();
  }
  /** As `load`, but keeps the player's picks for a while. */
  open() {
    const { data, loading, failed } = this.state;
    if (!loading && (!data || failed || Date.now() - this.#at > HOUR)) void this.load();
  }
  use(picks: Picks) {
    void this.#boards.pick(picks);
  }
  clear() {
    this.#boards.clear();
  }
}
export const teams = new EndgameTeams();

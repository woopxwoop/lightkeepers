import { Boards, type Answer, type Picks, type State } from "./endgame.ts";
import { session } from "../session.ts";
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
      session.read(() =>
        tauri.core.invoke<Answer>("endgame", {
          utcOffset: -new Date().getTimezoneOffset() / 60,
          picks,
        }),
      ),
    (state) => (this.state = state),
  );

  load() {
    this.#at = Date.now();
    return this.#boards.load();
  }
  /** Reading again drops the player's picks, so not for a while. */
  visit() {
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

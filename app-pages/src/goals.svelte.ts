import { GoalQueue, type Heard, type Look } from "./goal-queue.ts";
import type { Edit, LiveGoal, Selection } from "./live.ts";
import { answers, reach, UNTRIED } from "./reach.ts";
import { tauri } from "./tauri.ts";

const { invoke } = tauri.core;

/** `read_at` is when the site last answered with goals. Older apps leave it out. */
export type Tracking = Heard & { note: string; read_at?: number | null };

export const UNREACHED = "Couldn't reach Lightkeepers";

/** The account's goals, and the only way to change them. Both pages use it, so they agree. */
class Goals {
  #queue = new GoalQueue({
    send: (edit) => invoke<number>("edit_goal", { edit }),
    select: (selection) => void invoke("tracking", { selection }),
    changed: () => {
      this.all = this.#queue.goals;
      this.selection = this.#queue.selection;
      this.busy = this.#queue.busy;
    },
    // The first says what went wrong. The player's next change clears it.
    failed: (why) => (this.problem ||= why),
  });
  /** With the player's changes, saved or not. */
  all = $state.raw<LiveGoal[]>([]);
  selection = $state.raw<Selection>({ scope: "starred" });
  /** The app's goals don't include every change yet. Nothing has to wait for it. */
  busy = $state(false);
  #note = $state("");
  outdated = $state(false);
  offlineMessage = $derived(this.outdated ? "Update the app to see the latest." : "Offline. This may be out of date.");
  note = $derived(this.outdated ? this.offlineMessage : this.#note);
  #connected = $state(false);
  #reach = $state.raw(UNTRIED);
  /** Whether the site answered last time. */
  online = $derived(this.#reach.online);
  offline = $derived(this.#reach.offline);
  /** When the goals were read, in Unix seconds, if the app says. */
  readAt = $derived(this.#reach.readAt);
  /** `refresh` was asked, and the site hasn't answered yet. */
  refreshing = $state(false);
  editable = $derived(this.#connected && this.online);
  problem = $state("");

  get connected() {
    return this.#connected;
  }
  /** Only a new connection can be to another account. */
  set connected(on) {
    if (this.#connected && !on) {
      this.#queue.clear();
      this.problem = "";
      this.#reach = UNTRIED;
      this.refreshing = false;
    }
    this.#connected = on;
  }

  hear(tracking: Tracking) {
    const { note } = tracking;
    this.#queue.hear(tracking);
    // After a change, what was there stays until the goals arrive.
    if (!this.#queue.moving) this.#note = note;
    if (!answers(tracking)) return;
    // It is reached again, so that is no longer what's wrong.
    if (this.offline && !tracking.offline && this.problem === `${UNREACHED}.`) this.problem = "";
    this.#reach = reach(this.#reach, tracking);
    this.refreshing = false;
  }

  /** Whether the app's materials are only empty because a change made it read the goals again. */
  keeps(groups: unknown[] | null) {
    return this.#queue.moving && groups?.length === 0;
  }

  of(kind: string, item: string) {
    return this.all.find((goal) => goal.kind === kind && goal.item === item);
  }

  show(selection: Selection) {
    this.problem = "";
    this.#queue.show(selection);
  }

  /** Shows at once. Says later whether it was saved. */
  async change(edit: Edit, look?: Look): Promise<boolean> {
    if (!this.editable) return false;
    this.problem = "";
    return this.#queue.change(edit, look);
  }

  /** Adds a goal. `id` is there at once, `saved` says later whether it worked. */
  add(kind: string, item: string, look: Look) {
    const id = this.#queue.idFor(kind, item);
    return { id, saved: this.change({ edit: "add", id, kind, item }, look) };
  }

  /** Reads the goals again now. */
  refresh() {
    this.refreshing = true;
    invoke("tracking", { selection: null }).catch(() => (this.refreshing = false));
  }
}
export const goals = new Goals();

import type { Edit, LiveGoal, Selection } from "./live.ts";
import { tauri } from "./tauri.ts";

const { invoke } = tauri.core;

export type Tracking = {
  goals: LiveGoal[] | null;
  selection: Selection;
  note: string;
  offline: boolean;
  edits: number;
};

/** The account's goals, and the only way to change them. Both pages use it, so they agree. */
class Goals {
  all = $state.raw<LiveGoal[]>([]);
  selection = $state.raw<Selection>({ scope: "starred" });
  #note = $state("");
  outdated = $state(false);
  offlineMessage = $derived(this.outdated ? "Update the app to see the latest." : "Offline. This may be out of date.");
  note = $derived(this.outdated ? this.offlineMessage : this.#note);
  connected = $state(false);
  /** Whether the site answered last time. */
  online = $state(false);
  offline = $state(false);
  editable = $derived(this.connected && this.online);
  problem = $state("");
  #saving = $state(false);
  /** The app numbers each change: the last made here, and the last in `all`. */
  #made = $state(0);
  #loaded = $state(0);
  /** Until the goals include the last change, another would start from old ones. */
  busy = $derived(this.#saving || this.#made > this.#loaded);
  /** The goal being added, kept so that trying again can't add it twice. */
  #adding: { id: string; kind: string; item: string } | undefined;

  hear({ goals, selection, note, offline, edits }: Tracking) {
    this.all = goals ?? this.all;
    this.selection = selection;
    this.#note = note;
    // Null without being offline means they are still loading.
    if (goals || offline) {
      this.online = !offline;
      this.offline = offline;
      this.#loaded = edits;
    }
  }

  of(kind: string, item: string) {
    return this.all.find((goal) => goal.kind === kind && goal.item === item);
  }

  /** The app reads the goals again after a change, whether it worked or not. */
  async change(edit: Edit): Promise<boolean> {
    if (this.busy || !this.editable) return false;
    this.#saving = true;
    this.problem = "";
    try {
      this.#made = await invoke<number>("edit_goal", { edit });
      return true;
    } catch (error) {
      [this.#made, this.problem] = error as [number, string];
      return false;
    } finally {
      this.#saving = false;
    }
  }

  /** Adds a goal and returns its id, or nothing when that failed. */
  async add(kind: string, item: string): Promise<string | undefined> {
    if (this.#adding?.kind !== kind || this.#adding.item !== item)
      this.#adding = { id: crypto.randomUUID(), kind, item };
    const { id } = this.#adding;
    if (!(await this.change({ edit: "add", id, kind, item }))) return;
    this.#adding = undefined;
    return id;
  }

  /** Reads the goals again now. */
  refresh() {
    void invoke("tracking", { selection: null });
  }
}
export const goals = new Goals();

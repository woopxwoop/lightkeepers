import type { Audit } from "./audit.ts";
import { goals } from "./goals.svelte.ts";
import { Newest, type State } from "./newest.ts";
import { tauri } from "./tauri.ts";

class Audits {
  state = $state.raw<State<Audit>>({ data: null, loading: false, failed: false });
  saving = $state(false);
  problem = $state("");
  #account = 0;
  #read = new Newest(
    () => tauri.core.invoke<Audit>("audit"),
    (state) => (this.state = state),
  );

  load() {
    return this.#read.load();
  }

  clear() {
    this.#account++;
    this.#read.clear();
    this.saving = false;
    this.problem = "";
  }

  async save(change: { id: string; ignored: boolean } | { ids: string[] }) {
    if (this.saving || !goals.connected) return;
    const account = this.#account;
    this.saving = true;
    this.problem = "";
    try {
      if ("ids" in change) {
        if (!(await goals.change({ edit: "audit", ids: change.ids }))) {
          if (account === this.#account) this.problem = goals.problem || "Couldn't add to Goals. Try again.";
          return;
        }
      } else {
        await tauri.core.invoke("set_audit_ignored", change);
      }
      if (account === this.#account) await this.load();
    } catch {
      if (account === this.#account) this.problem = "Couldn't save your change. Try again.";
    } finally {
      if (account === this.#account) this.saving = false;
    }
  }
}
export const audits = new Audits();

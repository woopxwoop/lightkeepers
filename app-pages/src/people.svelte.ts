import type { CharacterAnalyticsMode, CharacterAnalyticsPayload } from "#lib/definitions.js";
import type { CharacterKit } from "#lib/types/character-kit.js";
import { untrack } from "svelte";
import type { Builds, Characters } from "./characters.ts";
import { Newest, type State } from "./newest.ts";
import { session } from "./session.ts";
import { tauri } from "./tauri.ts";

const { invoke } = tauri.core;
const HOUR = 3_600_000;

/** Public reads stay in memory across account changes. A successful null means no data. */
class ByCharacter<T> {
  states = $state.raw<Record<string, State<{ value: T | null }>>>({});
  #reads = new Map<string, Newest<{ value: T | null }>>();
  #read: (id: string) => Promise<T | null>;

  constructor(read: (id: string) => Promise<T | null>) {
    this.#read = read;
  }

  want(id: string) {
    let read = this.#reads.get(id);
    if (!read) {
      read = new Newest<{ value: T | null }>(
        async () => ({ value: await this.#read(id) }),
        // Called from an effect. Watching the cache here would trigger another read.
        (state) => (this.states = { ...untrack(() => this.states), [id]: state }),
      );
      this.#reads.set(id, read);
    }
    void read.want(HOUR);
  }
}

const analytics = (mode: CharacterAnalyticsMode) =>
  new ByCharacter<CharacterAnalyticsPayload>((id) => invoke("character_analytics", { id, mode }));

type Reads = { states: Record<string, State<unknown>>; want(id: string): void };

class People {
  builds = new ByCharacter<Builds>((id) => invoke("character_builds", { id }));
  kit = new ByCharacter<CharacterKit>((id) => invoke("character_kit", { id }));
  analytics = { stygian: analytics("stygian"), abyss: analytics("abyss") };

  state = $state.raw<State<Characters>>({ data: null, loading: false, failed: false });
  #characters = new Newest(
    () => session.read(() => invoke<Characters>("characters")),
    (state) => (this.state = state),
  );
  load() {
    return this.#characters.load();
  }
  /** What the open tab reads. */
  #open = $state.raw<{ read: Reads; id: string }>();
  show(read: Reads, id: string) {
    this.#open = { read, id };
    read.want(id);
  }
  #opened = $derived(this.#open?.read.states[this.#open.id]);
  /** Something on the page couldn't be read again. */
  stale = $derived(this.state.failed || (!!this.#opened?.data && this.#opened.failed));

  visit() {
    void this.#characters.want(0);
    this.#open?.read.want(this.#open.id);
  }
  /** The site is back. */
  retry() {
    if (this.#opened?.failed) this.#open?.read.want(this.#open.id);
  }
  /** Reads the characters, unless they were read lately. */
  wantAll() {
    void this.#characters.want(HOUR);
  }
  /** Another account, or none. Builds are the same for everyone. */
  clear() {
    this.#characters.clear();
  }
}
export const people = new People();

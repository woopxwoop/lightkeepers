/** What the site sends (`docs/sync-endgame.md` there), and which answer counts. */
export type Mode = "abyss" | "stygian";
export type Pins = Record<string, string>;
export type Picks = { mode: Mode; pins: Pins };

export type Person = {
  name: string;
  element: string | null;
  icon: string;
  card: string;
  art: string;
};
export type People = Record<string, Person>;

export type Picture = { name: string; icon: string };
export type Offer = {
  members: string[];
  missing: string[];
  inUse: boolean;
  best: boolean;
  changes: string[];
  pins: Pins;
};
export type Slot = {
  slot: string;
  label: string;
  usage: number | null;
  members: string[];
  missing: string[];
  mark: "pick" | "adjusted" | null;
  movedIn: string[];
  chambers: { label: string; enemies: Picture[] }[];
  boss: { name: string; art: string | null } | null;
  offers: Offer[];
};
export type Board = {
  meta: string[];
  predicted: boolean;
  changed: boolean;
  closest: boolean;
  slots: Slot[] | null;
};

export type Hint = { kind: "element"; element: string } | { kind: "good" | "hazard"; label: string };
export type Stage = { boss: string | null; elite: boolean; enemies: Picture[]; hints: Hint[] };
export type Act = { act: number; enemyLevel: number; stages: Stage[] };
export type Arcana = Stage & { enemyLevel: number; hazard: string | null };
export type Member = { id: string; level: number | null; guest: boolean };
export type Difficulty = {
  difficulty: number;
  name: string;
  minLevel: number;
  /** These count the trial characters. */
  count: number;
  required: number;
  limit: number;
  missing: number;
  friendFills: boolean;
  cast: { ready: Member[]; below: Member[] };
  steps: {
    levelCount: number;
    levelOptions: { id: string; level: number }[];
    newCharacters: number;
    easier: { difficulty: number; levels: number; name: string } | null;
  };
  acts: Act[];
  arcana: Arcana[];
};
export type Season = {
  when: "now" | "next";
  month: string;
  countdown: string;
  elements: string[];
  trials: string[];
  difficulty: number;
  difficulties: Difficulty[];
};

type Parts = { abyss: Board | null; stygian: Board | null; theater: Season[] | null };
export type Endgame = { hasRoster: boolean; characters: People } & Parts;
/** One board alone has only itself. */
export type Answer = Pick<Endgame, "hasRoster" | "characters"> & Partial<Parts>;

export type State = {
  data: Endgame | null;
  loading: boolean;
  /** Whether the last read of everything failed. */
  failed: boolean;
  /** The board being worked out again, and the one where that failed. */
  busy: Record<Mode, boolean>;
  stuck: Mode | null;
};

const start = (): State => ({
  data: null,
  loading: false,
  failed: false,
  busy: { abyss: false, stygian: false },
  stuck: null,
});

/**
 * Reads everything, or one board with the player's picks, and shows for each
 * part the answer to the latest question that has one. So a slow answer never
 * replaces a newer pick or roster, and nothing asked before `clear`, such as
 * for an earlier account, shows at all.
 */
export class Boards {
  #asked = 0;
  #everything = 0;
  #board: Record<Mode, number> = { abyss: 0, stygian: 0 };
  /** The latest question with an answer, and the pick that `stuck` is about. */
  #answered = 0;
  #failed = 0;
  /** The question each part's answer belongs to. */
  #shown = { abyss: 0, stygian: 0, theater: 0 };
  #state = start();
  readonly #read: (picks: Picks | null) => Promise<Answer>;
  readonly #show: (state: State) => void;

  constructor(read: (picks: Picks | null) => Promise<Answer>, show: (state: State) => void) {
    this.#read = read;
    this.#show = show;
  }

  #set(state: Partial<State>) {
    this.#state = { ...this.#state, ...state };
    this.#show(this.#state);
  }

  #take(at: number, answer: Answer) {
    const { data } = this.#state;
    const next: Endgame = { abyss: null, stygian: null, theater: null, ...data, ...answer };
    for (const part of ["abyss", "stygian", "theater"] as const) {
      if (!(part in answer)) continue;
      if (at > this.#shown[part]) this.#shown[part] = at;
      else Object.assign(next, { [part]: data?.[part] ?? null });
    }
    next.characters = { ...data?.characters, ...answer.characters };
    if (at > this.#answered) this.#answered = at;
    else next.hasRoster = data!.hasRoster;
    const { stuck } = this.#state;
    // Something newer than the failed pick is on the board now.
    this.#set({ data: next, stuck: stuck && this.#shown[stuck] > this.#failed ? null : stuck });
  }

  async load() {
    const at = ++this.#asked;
    this.#everything = at;
    this.#set({ loading: true, stuck: null });
    const answer = await this.#read(null).catch(() => null);
    if (at <= this.#cleared) return;
    if (answer) this.#take(at, answer);
    if (at === this.#everything) this.#set({ loading: false, failed: !answer });
  }

  async pick(picks: Picks) {
    const { mode } = picks;
    const at = ++this.#asked;
    this.#board[mode] = at;
    this.#set({ busy: { ...this.#state.busy, [mode]: true }, stuck: null });
    const answer = await this.#read(picks).catch(() => null);
    if (at <= this.#cleared) return;
    if (answer) this.#take(at, answer);
    if (at !== this.#board[mode]) return;
    this.#set({ busy: { ...this.#state.busy, [mode]: false } });
    if (answer || at < this.#shown[mode]) return;
    this.#failed = at;
    this.#set({ stuck: mode });
  }

  #cleared = 0;
  clear() {
    this.#cleared = this.#asked;
    this.#state = start();
    this.#show(this.#state);
  }
}

/** The note under a difficulty: who is ready, or how many it takes. */
export function standing(difficulty: Difficulty, hasRoster: boolean): string {
  if (!hasRoster) return `${difficulty.required}`;
  if (difficulty.missing === 0) return "✓";
  return difficulty.friendFills ? "+ friend" : `${difficulty.count}/${difficulty.required}`;
}

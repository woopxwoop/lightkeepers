import type { Edit, LiveGoal, Selection, SiteLevels } from "./live.ts";
import { fromSite } from "./live.ts";
import { levelText } from "./planner.ts";

/** What a new goal shows until the site has made it. */
export type Look = {
  name: string;
  icon: string | null;
  summary?: string | null;
};

type Change = {
  edit: Edit;
  look?: Look;
  /** The app's number for it, once saved. */
  number?: number;
  settle: (saved: boolean) => void;
};

/** What the app said last. `goals` is null when it has no new list. */
export type Heard = {
  goals: LiveGoal[] | null;
  selection: Selection;
  offline: boolean;
  /** The last change that `goals` is sure to include. */
  edits: number;
};

type App = {
  /** Saves one change and returns its number. Throws the number and why it failed. */
  send: (edit: Edit) => Promise<number>;
  select: (selection: Selection) => void;
  changed: () => void;
  failed: (why: string) => void;
};

/** An edit without an id, for several goals at once, shows when the app's goals have it. */
const idOf = (edit: Edit): string | undefined =>
  "id" in edit ? edit.id : undefined;

const same = (a: Selection, b: Selection) =>
  a.scope === "goal"
    ? b.scope === "goal" && a.goal === b.goal
    : a.scope === b.scope;

/** As the site's `goalRowSummary`. */
function words(start: SiteLevels, target: SiteLevels): string {
  const [from, to] = [fromSite(start), fromSite(target)];
  const parts = [
    ["Lv ", levelText(from), levelText(to)],
    ["", from.talents.join("/"), to.talents.join("/")],
  ].filter(([, before, after]) => before !== after);
  return (
    parts
      .map(([label, before, after]) => `${label}${before} → ${after}`)
      .join(", ") || `Lv ${levelText(from)}`
  );
}

/** The goals after one change. Making it twice is the same as once. */
function apply(goals: LiveGoal[], { edit, look }: Change): LiveGoal[] {
  const patch = (id: string, change: (goal: LiveGoal) => Partial<LiveGoal>) =>
    goals.map((goal) => (goal.id === id ? { ...goal, ...change(goal) } : goal));
  switch (edit.edit) {
    case "add": {
      const { id, kind, item } = edit;
      if (goals.some((goal) => goal.id === id)) return goals;
      const { name = item, icon = null, summary = null } = look ?? {};
      // The site decides the levels.
      return [
        ...goals,
        {
          id,
          kind,
          item,
          name,
          icon,
          summary,
          starred: true,
          start: null,
          target: null,
        },
      ];
    }
    case "remove":
      return goals.filter(({ id }) => id !== edit.id);
    case "star":
      return patch(edit.id, () => ({ starred: edit.starred }));
    case "target":
      return patch(edit.id, ({ start, summary }) => ({
        target: edit.target,
        summary: start ? words(start, edit.target) : summary,
      }));
    default:
      return goals;
  }
}

/**
 * The player's changes over the app's goals. They show at once, are saved one at
 * a time in order, and stay until the app's goals include them.
 */
export class GoalQueue {
  #app: App;
  #base: LiveGoal[] = [];
  /** The last change in `#base`. */
  #loaded = 0;
  /** Oldest first: saved ones, then the one being saved, then the rest. */
  #changes: Change[] = [];
  #sending: Change | undefined;
  #selection: Selection = { scope: "starred" };
  /** A new goal the player opened. The app is told once it is saved. */
  #opening: string | undefined;
  /** The open goal, while it is being removed. The app is told once it is gone. */
  #leaving: string | undefined;
  /** What a change made the app select, until its goals arrive. */
  #moved: Selection | undefined;
  /** Ids of adds that failed: it may be there after all, and trying again must not add two. */
  #failed = new Map<string, string>();

  constructor(app: App) {
    this.#app = app;
  }

  get goals(): LiveGoal[] {
    return this.#changes.reduce(apply, this.#base);
  }

  get selection(): Selection {
    if (this.#opening !== undefined)
      return { scope: "goal", goal: this.#opening };
    if (this.#moved) return this.#moved;
    const now = this.#selection;
    return now.scope === "goal" && this.#removes(now.goal)
      ? this.#fallback()
      : now;
  }

  /** Whether the app's goals still lack a change. */
  get busy(): boolean {
    return this.#changes.length > 0;
  }

  /** A change moved the selection. The app counts nothing until it has read the goals again. */
  get moving(): boolean {
    return this.#moved !== undefined;
  }

  hear({ goals, selection, offline, edits }: Heard) {
    this.#selection = selection;
    if (goals) {
      this.#base = goals;
      this.#loaded = edits;
      this.#changes = this.#changes.filter(
        ({ number }) => number === undefined || number > edits,
      );
    }
    // Without goals, the app names what it is loading. Anything else than what
    // was asked means that it couldn't select that.
    if (this.#moved && (offline || !!goals === same(this.#moved, selection)))
      this.#moved = undefined;
    if (offline && this.#drop(({ number }) => number === undefined))
      this.#app.failed("Couldn't reach Lightkeepers.");
    this.#app.changed();
  }

  /** The player opens a goal or a list. */
  show(selection: Selection) {
    this.#moved = this.#opening = this.#leaving = undefined;
    // The app doesn't know a goal that isn't saved, and would leave it.
    if (selection.scope === "goal" && this.#adds(selection.goal))
      this.#opening = selection.goal;
    else this.#app.select(selection);
    this.#app.changed();
  }

  /** The id to add a goal with. */
  idFor(kind: string, item: string): string {
    return this.#failed.get(`${kind} ${item}`) ?? crypto.randomUUID();
  }

  /** Whether it was saved. A change that a newer one replaced wasn't. */
  change(edit: Edit, look?: Look): Promise<boolean> {
    const id = idOf(edit);
    const open = this.selection;
    if (id !== undefined)
      this.#drop(
        (change) =>
          idOf(change.edit) === id &&
          (edit.edit === "remove" || change.edit.edit === edit.edit),
      );
    const saved = new Promise<boolean>((settle) =>
      this.#changes.push({ edit, look, settle }),
    );
    if (edit.edit === "remove" && open.scope === "goal" && open.goal === id) {
      // The app never had an unsaved one open.
      if (this.#opening === undefined) this.#leaving = id;
      this.#opening = this.#moved = undefined;
    }
    this.#app.changed();
    this.#next();
    return saved;
  }

  /** Forgets everything of this account. A change being saved can't be stopped, only ignored. */
  clear() {
    const left = this.#changes;
    this.#changes = [];
    this.#base = [];
    this.#sending = this.#opening = this.#leaving = this.#moved = undefined;
    this.#failed.clear();
    for (const { settle } of left) settle(false);
    this.#app.changed();
  }

  #adds(id: string) {
    return this.#changes.some(
      ({ edit, number }) =>
        edit.edit === "add" && edit.id === id && number === undefined,
    );
  }

  #removes(id: string) {
    return this.#changes.some(
      ({ edit }) => edit.edit === "remove" && edit.id === id,
    );
  }

  /** What to show instead of a removed goal: a list that has something in it. */
  #fallback(): Selection {
    const goals = this.goals;
    return {
      scope:
        goals.length && !goals.some(({ starred }) => starred)
          ? "all"
          : "starred",
    };
  }

  #move(selection: Selection) {
    this.#opening = this.#leaving = undefined;
    this.#moved = selection;
    this.#app.select(selection);
  }

  /** Drops the changes that match and weren't sent, and says whether there were any. */
  #drop(matches: (change: Change) => boolean): boolean {
    const dropped = this.#changes.filter(
      (change) =>
        change !== this.#sending &&
        change.number === undefined &&
        matches(change),
    );
    if (!dropped.length) return false;
    this.#changes = this.#changes.filter((change) => !dropped.includes(change));
    if (
      dropped.some(
        ({ edit }) => edit.edit === "add" && edit.id === this.#opening,
      )
    )
      this.#opening = undefined;
    if (
      dropped.some(
        ({ edit }) => edit.edit === "remove" && edit.id === this.#leaving,
      )
    )
      this.#leaving = undefined;
    for (const { settle } of dropped) settle(false);
    return true;
  }

  #next() {
    if (this.#sending) return;
    const change = this.#changes.find(({ number }) => number === undefined);
    if (!change) return;
    this.#sending = change;
    this.#app.send(change.edit).then(
      (number) => this.#sent(change, number),
      (error: unknown) =>
        this.#sent(
          change,
          undefined,
          Array.isArray(error) ? String(error[1]) : String(error),
        ),
    );
  }

  #sent(change: Change, number: number | undefined, why = "") {
    // Another account's.
    if (this.#sending !== change) return;
    this.#sending = undefined;
    const { edit } = change;
    const added = edit.edit === "add" ? edit : undefined;
    if (number === undefined) {
      this.#changes = this.#changes.filter((other) => other !== change);
      if (added) {
        this.#failed.set(`${added.kind} ${added.item}`, added.id);
        this.#drop((other) => idOf(other.edit) === added.id);
        if (this.#opening === added.id) this.#opening = undefined;
      }
      if (edit.edit === "remove" && this.#leaving === edit.id)
        this.#leaving = undefined;
      this.#app.failed(why);
    } else {
      change.number = number;
      // The goals can arrive before the answer.
      if (number <= this.#loaded)
        this.#changes = this.#changes.filter((other) => other !== change);
      if (added) {
        this.#failed.delete(`${added.kind} ${added.item}`);
        if (this.#opening === added.id)
          this.#move({ scope: "goal", goal: added.id });
      }
      if (edit.edit === "remove" && this.#leaving === edit.id)
        this.#move(this.#fallback());
    }
    change.settle(number !== undefined);
    this.#app.changed();
    this.#next();
  }
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { GoalQueue } from "./goal-queue.ts";
import type { Edit, LiveGoal, Selection, SiteLevels } from "./live.ts";
import { random } from "./random.ts";

const level = (level: number, skill = 1): SiteLevels => ({
  level,
  ascension: 6,
  talents: { normal: 1, skill, burst: 1 },
});
const goal = (id: string, starred = true): LiveGoal => ({
  id,
  name: id,
  kind: "character",
  item: `item ${id}`,
  starred,
  summary: null,
  icon: null,
  start: level(80),
  target: level(90),
});
const settled = () => new Promise((done) => setImmediate(done));
const star = (id: string, starred: boolean): Edit => ({ edit: "star", id, starred });
const remove = (id: string): Edit => ({ edit: "remove", id });
const target = (id: string, to: number): Edit => ({ edit: "target", id, target: level(to) });
const add = (id: string): Edit => ({ edit: "add", id, kind: "character", item: `item ${id}` });

/** What the site does with a change. It throws for a goal that isn't there. */
function save(goals: LiveGoal[], edit: Edit): LiveGoal[] {
  if (edit.edit === "remove") return goals.filter(({ id }) => id !== edit.id);
  if (edit.edit === "audit") throw new Error("Expected a single-goal edit");
  const old = goals.find(({ id }) => id === edit.id);
  if (edit.edit === "add") return old ? goals : [...goals, goal(edit.id)];
  if (!old) throw "This goal was removed.";
  const next = edit.edit === "star" ? { starred: edit.starred } : { target: edit.target };
  return goals.map((goal) => (goal === old ? { ...goal, ...next } : goal));
}

/** A queue whose saves end when the test says so. */
function setup(goals: LiveGoal[], selection: Selection = { scope: "starred" }) {
  const sent: { edit: Edit; ok: (number: number) => void; fail: (number: number, why: string) => void }[] = [];
  const selected: Selection[] = [];
  const problems: string[] = [];
  const queue = new GoalQueue({
    send: (edit) =>
      new Promise((ok, no) => sent.push({ edit, ok, fail: (number, why) => no([number, why]) })),
    select: (next) => selected.push(next),
    changed: () => {},
    failed: (why) => problems.push(why),
  });
  const hear = (goals: LiveGoal[] | null, edits: number, more: { offline?: boolean; selection?: Selection } = {}) =>
    queue.hear({ goals, edits, offline: false, selection, ...more });
  hear(goals, 0);
  const starred = () => queue.goals.filter(({ starred }) => starred).map(({ id }) => id).join("");
  const ids = () => queue.goals.map(({ id }) => id).join("");
  return { queue, sent, selected, problems, hear, starred, ids };
}

test("a quick star and unstar show at once, and only the last waits to be sent", async () => {
  const { queue, sent, starred, hear } = setup([goal("a"), goal("b")]);
  const saved = [false, true, false].map((on) => queue.change(star("a", on)));
  assert.equal(starred(), "b");
  sent[0]!.ok(1);
  await settled();
  // The middle one was replaced before it was sent.
  assert.deepEqual(sent.map(({ edit }) => edit), [star("a", false), star("a", false)]);
  assert.equal(await saved[1], false);
  sent[1]!.ok(2);
  assert.deepEqual([await saved[0], await saved[2]], [true, true]);
  hear([goal("a", false), goal("b")], 2);
  assert.equal(starred(), "b");
  assert.equal(queue.busy, false);
});

test("two goals at once are saved in order, and older lists don't bring anything back", async () => {
  const old = [goal("a"), goal("b"), goal("c")];
  const { queue, sent, ids, starred, hear } = setup(old);
  void queue.change(remove("a"));
  void queue.change(star("b", false));
  assert.equal(sent.length, 1);
  hear(old, 0);
  assert.deepEqual([ids(), starred()], ["bc", "c"]);
  sent[0]!.ok(1);
  await settled();
  assert.deepEqual(sent[1]!.edit, star("b", false));
  hear(old, 0);
  assert.deepEqual([ids(), starred()], ["bc", "c"]);
  hear(old.slice(1), 1);
  assert.deepEqual([ids(), starred()], ["bc", "c"]);
  // The goals arrive before the answer that they include it.
  hear([goal("b", false), goal("c")], 2);
  sent[1]!.ok(2);
  await settled();
  assert.deepEqual([ids(), starred(), queue.busy], ["bc", "c", false]);
});

test("a failure in the middle puts back only that change", async () => {
  const { queue, sent, ids, starred, problems } = setup([goal("a"), goal("b"), goal("c")]);
  const saved = [queue.change(star("a", false)), queue.change(remove("b")), queue.change(star("c", false))];
  sent[0]!.ok(1);
  await settled();
  sent[1]!.fail(2, "Couldn't change this goal.");
  await settled();
  assert.deepEqual([ids(), starred()], ["abc", "b"]);
  assert.deepEqual(problems, ["Couldn't change this goal."]);
  sent[2]!.ok(3);
  assert.deepEqual(await Promise.all(saved), [true, false, true]);
});

test("removing the open goal while its target is saved goes back to a list", async () => {
  const open: Selection = { scope: "goal", goal: "a" };
  const { queue, sent, ids, selected, hear } = setup([goal("a"), goal("b", false)], open);
  void queue.change(target("a", 85));
  assert.equal(queue.goals[0]!.summary, "Lv 80/90 → 85/90");
  void queue.change(target("a", 88));
  void queue.change(remove("a"));
  assert.equal(ids(), "b");
  // Nothing is starred now, so the starred goals would be empty.
  assert.deepEqual(queue.selection, { scope: "all" });
  sent[0]!.ok(1);
  await settled();
  assert.deepEqual(sent.map(({ edit }) => edit), [target("a", 85), remove("a")]);
  assert.deepEqual(selected, []);
  sent[1]!.ok(2);
  await settled();
  assert.deepEqual(selected, [{ scope: "all" }]);
  // The app empties its materials until the goals are there.
  hear(null, 0, { selection: { scope: "all" } });
  assert.equal(queue.moving, true);
  hear([goal("b", false)], 2, { selection: { scope: "all" } });
  assert.equal(queue.moving, false);
});

test("a removal that fails opens the goal again, unless the player went elsewhere", async () => {
  for (const elsewhere of [false, true]) {
    const open: Selection = { scope: "goal", goal: "a" };
    const { queue, sent, selected, hear } = setup([goal("a"), goal("b")], open);
    void queue.change(remove("a"));
    if (elsewhere) {
      queue.show({ scope: "all" });
      hear(null, 0, { selection: { scope: "all" } });
    }
    sent[0]!.fail(1, "no");
    await settled();
    assert.deepEqual(queue.selection, elsewhere ? { scope: "all" } : open);
    assert.equal(selected.length, Number(elsewhere));
  }
});

test("a new goal opens at once, and the app is told when it is saved", async () => {
  const { queue, sent, selected, hear, starred } = setup([goal("a")]);
  void queue.change(add("n"), { name: "New", icon: null });
  queue.show({ scope: "goal", goal: "n" });
  void queue.change(star("n", false));
  assert.deepEqual(queue.selection, { scope: "goal", goal: "n" });
  assert.equal(queue.goals[1]!.name, "New");
  assert.deepEqual(selected, []);
  sent[0]!.ok(1);
  await settled();
  assert.deepEqual(selected, [{ scope: "goal", goal: "n" }]);
  assert.deepEqual(sent[1]!.edit, star("n", false));
  // The site's levels arrive, and the star is still the player's.
  hear([goal("a"), goal("n")], 1, { selection: { scope: "goal", goal: "n" } });
  assert.deepEqual([starred(), queue.goals[1]!.target], ["a", level(90)]);
});

test("nothing more is sent for a goal that couldn't be added, and trying again uses its id", async () => {
  const { queue, sent, ids } = setup([goal("a")]);
  const id = queue.idFor("character", "item n");
  const edit = { ...add(id), item: "item n" } as Edit;
  void queue.change(edit);
  queue.show({ scope: "goal", goal: id });
  const later = queue.change(star(id, false));
  void queue.change(star("a", false));
  sent[0]!.fail(1, "You have 100 goals already.");
  assert.equal(await later, false);
  assert.deepEqual([ids(), queue.selection], ["a", { scope: "starred" }]);
  assert.deepEqual(sent[1]!.edit, star("a", false));
  assert.equal(queue.idFor("character", "item n"), id);
});

test("another account gets none of the changes", async () => {
  const { queue, sent, ids, hear, problems, starred } = setup([goal("a"), goal("b")]);
  const saved = [queue.change(star("a", false)), queue.change(remove("b"))];
  queue.clear();
  assert.deepEqual(await Promise.all(saved), [false, false]);
  assert.equal(ids(), "");
  hear([goal("a"), goal("b")], 0);
  assert.equal(starred(), "ab");
  void queue.change(remove("a"));
  // The old account's save ends while the new one's is under way.
  sent[0]!.fail(1, "Couldn't reach Lightkeepers.");
  await settled();
  assert.deepEqual([ids(), problems.length], ["b", 0]);
  assert.deepEqual(sent.map(({ edit }) => edit), [star("a", false), remove("a")]);
});

test("going offline puts back what wasn't sent, and keeps what was saved", async () => {
  const { queue, sent, ids, hear, problems } = setup([goal("a"), goal("b"), goal("c")]);
  void queue.change(remove("a"));
  sent[0]!.ok(1);
  await settled();
  void queue.change(remove("b"));
  void queue.change(remove("c"));
  hear(null, 1, { offline: true });
  assert.deepEqual([ids(), problems.length], ["c", 1]);
  sent[1]!.ok(2);
  await settled();
  assert.deepEqual([ids(), sent.length], ["c", 2]);
});

test("a goal shows what the player did last, whatever arrives, unless a change of it failed", async () => {
  let checked = 0;
  let failures = 0;
  for (let seed = 0; seed < 600; seed++) {
    const pick = random(seed);
    let site = [goal("a"), goal("b", false), goal("c")];
    /** The player's own list: every change made to it at once. */
    let mine = site;
    const failed = new Set<string>();
    /** Made for a goal before it turned out that it couldn't be added. */
    const barred = new Set<Edit>();
    const wrong: string[] = [];
    const made: Edit[] = [];
    const sent: Edit[] = [];
    let saving = 0;
    // The app: one thread that answers events in order, and only the last read counts.
    let scope: Selection = { scope: "starred" };
    let [edits, loaded, generation] = [0, 0, 0];
    /** What will happen, in an order the seed decides. */
    const soon: (() => void)[] = [];
    const publish = (goals: LiveGoal[] | null) =>
      queue.hear({ goals, selection: scope, offline: false, edits: loaded });
    const ask = () => {
      const [mark, at] = [edits, ++generation];
      soon.push(() => {
        const read = site;
        soon.push(() => {
          if (at !== generation) return;
          loaded = mark;
          const { scope: kind } = scope;
          if (kind === "goal" && !read.some(({ id }) => id === (scope as { goal: string }).goal)) {
            scope = { scope: "starred" };
            ask();
          } else publish(read);
        });
      });
    };
    const queue = new GoalQueue({
      send: (edit) =>
        new Promise((ok, no) => {
          if (++saving > 1) wrong.push("two at a time");
          if (barred.has(edit)) wrong.push("sent after a failed add");
          sent.push(edit);
          soon.push(() => {
            const fails = pick(8) === 0;
            // A save can also work without the app hearing of it.
            let why = fails ? "no" : "";
            if (!fails || pick(2))
              try {
                site = save(site, edit);
              } catch (error) {
                why = String(error);
              }
            const number = ++edits;
            // An older answer can still get in before this is heard.
            soon.push(ask);
            soon.push(() => {
              saving--;
              if (!why) return ok(number);
              failures++;
              if ("id" in edit) failed.add(edit.id);
              if (edit.edit === "add")
                for (const other of made) if ("id" in other && other.id === edit.id) barred.add(other);
              no([number, why]);
            });
          });
        }),
      select: (next) => {
        scope = next;
        publish(null);
        ask();
      },
      changed: () => {},
      failed: () => {},
    });
    publish(site);
    const check = (when: string) => {
      const shown = (goals: LiveGoal[]) =>
        goals
          .filter(({ id }) => !failed.has(id))
          .map(({ id, starred, target }) => `${id} ${starred} ${target?.level ?? 90}`);
      assert.deepEqual(shown(queue.goals), shown(mine), `seed ${seed}, ${when}`);
      const open = queue.selection;
      if (open.scope === "goal" && !failed.has(open.goal))
        assert.ok(queue.goals.some(({ id }) => id === open.goal), `seed ${seed}, ${when}: open`);
      checked++;
    };
    for (let step = 0; step < 60 || soon.length; step++) {
      const there = queue.goals;
      const one = there[pick(there.length || 1)];
      const what = step < 60 ? pick(14) : 99;
      let edit: Edit | undefined;
      if (what === 0) edit = add(`n${step}`);
      else if (one && what === 1) edit = remove(one.id);
      else if (one && what < 5) edit = star(one.id, !one.starred);
      else if (one?.start && what === 5) edit = target(one.id, 81 + pick(9));
      else if (one && what === 6) queue.show({ scope: "goal", goal: one.id });
      else if (what === 7) queue.show({ scope: "all" });
      else if (what === 8) ask();
      else if (soon.length) soon.splice(pick(Math.min(3, soon.length)), 1)[0]!();
      if (edit) {
        made.push(edit);
        try {
          mine = save(mine, edit);
        } catch {
          // It failed before, so what it shows isn't checked.
        }
        void queue.change(edit);
        if (edit.edit === "add" && pick(2)) queue.show({ scope: "goal", goal: edit.id });
      }
      if (pick(2)) await settled();
      check(`step ${step}`);
    }
    // The app reads again from time to time.
    for (let i = 0; i < 100 && (i < 3 || queue.busy); i++) {
      await settled();
      ask();
      while (soon.length) soon.shift()!();
    }
    assert.equal(queue.busy, false, `seed ${seed}`);
    assert.deepEqual(queue.goals, site, `seed ${seed}: the site's goals in the end`);
    assert.deepEqual(queue.selection, scope, `seed ${seed}: the app's selection in the end`);
    assert.deepEqual(wrong, [], `seed ${seed}`);
    const order = sent.map((edit) => made.indexOf(edit));
    assert.deepEqual(order, order.toSorted((a, b) => a - b), `seed ${seed}: in order`);
  }
  assert.ok(checked > 30_000 && failures > 300, `${checked} checked, ${failures} failures`);
});

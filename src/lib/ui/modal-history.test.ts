/**
 * Run: pnpm exec tsx --test src/lib/ui/modal-history.test.ts
 */
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createModalHistory, type HistoryMark } from "./modal-history.ts";

type Entry = { href: string; depth: number } & Partial<HistoryMark>;

/** A browser tab: moves land later, as `popstate` does. */
class FakeTab {
  entries: Entry[] = [
    { href: "/home", depth: 0 },
    { href: "/page", depth: 0 },
  ];
  at = 1;
  loading = false;
  tasks: Array<{ run: () => void; due: number }> = [];
  now = 0;
  runs = 0;

  history = createModalHistory({
    push: (mark) => this.add({ href: this.entries[this.at].href, ...mark }),
    mark: (mark) => Object.assign(this.entries[this.at], mark),
    read: () => ({ run: "", beyond: 0, ...this.entries[this.at] }),
    newRun: () => String(++this.runs),
    go: (delta) => this.defer(() => this.move(delta), 5),
    href: () => this.entries[this.at].href,
    setAddress: (href) => (this.entries[this.at].href = href),
    navigating: () => this.loading,
    defer: (run, ms) => this.defer(run, ms),
  });

  private defer(run: () => void, ms: number) {
    this.tasks.push({ run, due: this.now + ms });
  }
  private move(by: number) {
    // A browser ignores a move past either end.
    if (!this.entries[this.at + by]) return;
    this.at += by;
    this.history.onPop();
  }
  add(entry: Entry) {
    this.entries = [...this.entries.slice(0, this.at + 1), entry];
    this.at += 1;
  }
  settle() {
    while (this.tasks.length > 0) {
      this.tasks.sort((a, b) => a.due - b.due);
      const { run, due } = this.tasks.shift()!;
      this.now = due;
      run();
    }
  }
  back() {
    this.move(-1);
    this.settle();
  }
  forward() {
    this.move(1);
    this.settle();
  }
  /** Tap a link inside an open modal, which also closes it. */
  follow(m: { close: () => void }, href: string) {
    this.history.onLink();
    m.close();
    this.add({ href, depth: 0 });
    this.history.onNavigate(href, false);
    this.settle();
  }
  get address() {
    return this.entries[this.at].href;
  }
  get hrefs() {
    return this.entries.map((e) => e.href);
  }
}

let tab: FakeTab;
beforeEach(() => (tab = new FakeTab()));

function modal(layer = 1, locked = false) {
  const m = { open: true, locked, close: () => {} };
  const release = tab.history.opened({
    layer,
    locked: () => m.locked,
    close: () => m.close(),
  });
  m.close = () => {
    m.open = false;
    release();
  };
  return m;
}

describe("modal history", () => {
  it("Back closes the modal and stays on the page", () => {
    const m = modal();
    tab.settle();
    tab.back();
    assert.equal(m.open, false);
    assert.equal(tab.at, 1);
  });

  it("has its entry as soon as it opens", () => {
    const m = modal();
    tab.back(); // before any timer has run
    assert.equal(m.open, false);
    assert.equal(tab.at, 1);
  });

  it("closing it another way leaves no extra Back", () => {
    const m = modal();
    tab.settle();
    m.close();
    tab.settle();
    assert.equal(tab.at, 1);
  });

  it("Back closes nested modals one at a time, top first", () => {
    const under = modal(1);
    const over = modal(2);
    tab.settle();
    tab.back();
    assert.deepEqual([under.open, over.open], [true, false]);
    tab.back();
    assert.equal(under.open, false);
    assert.equal(tab.at, 1);
  });

  it("one modal replacing another reuses the entry", () => {
    const drawer = modal();
    tab.settle();
    drawer.close();
    const sheet = modal();
    tab.settle();
    assert.equal(sheet.open, true);
    assert.equal(tab.at, 2);
    tab.back();
    assert.equal(sheet.open, false);
    assert.equal(tab.at, 1);
  });

  it("a modal opening while the last one's entry is removed still gets one", () => {
    const first = modal();
    tab.settle();
    first.close();
    tab.tasks.shift()!.run(); // asked to go back, not there yet
    const second = modal();
    tab.settle();
    assert.equal(second.open, true);
    assert.equal(tab.at, 2);
  });

  it("a locked modal stays open and keeps its entry", () => {
    const m = modal(1, true);
    tab.settle();
    tab.back();
    assert.equal(m.open, true);
    assert.equal(tab.at, 2);
  });

  it("keeps an address that changed while the modal was open", () => {
    for (const how of ["back", "close"] as const) {
      tab = new FakeTab();
      const m = modal();
      tab.settle();
      tab.entries[tab.at] = { href: "/page?char=Furina", depth: 0 };
      tab.history.onAddressChange("/page?char=Furina");
      if (how === "back") tab.back();
      else m.close();
      tab.settle();
      assert.equal(tab.at, 1, how);
      assert.equal(tab.entries[1].href, "/page?char=Furina", how);
    }
  });

  it("a tapped link navigates, and Back from there needs one press", () => {
    const m = modal();
    tab.settle();
    tab.history.onLink();
    m.close();
    tab.loading = true;
    tab.tasks
      .sort((a, b) => a.due - b.due)
      .shift()!
      .run();
    assert.equal(tab.at, 2, "history untouched while the link loads");
    tab.loading = false;
    tab.add({ href: "/next", depth: 0 });
    tab.history.onNavigate("/next", false);
    tab.settle();
    assert.equal(tab.entries[tab.at].href, "/next");

    tab.back();
    assert.equal(tab.at, 1);
    assert.deepEqual(tab.hrefs.slice(0, 2), ["/home", "/page"]);
  });

  it("Forward after that Back reaches the next page, every time", () => {
    tab.follow(modal(), "/next");
    for (let i = 0; i < 3; i++) {
      tab.back();
      assert.equal(tab.at, 1);
      tab.forward();
      assert.equal(tab.address, "/next");
    }
    // Still true after going further back, where the page's mark is reread.
    tab.back();
    tab.back();
    assert.equal(tab.address, "/home");
    tab.forward();
    tab.forward();
    assert.equal(tab.address, "/next");
  });

  it("Back and Forward work across two pages left from a modal", () => {
    tab.follow(modal(), "/b");
    tab.follow(modal(), "/c");
    for (const href of ["/b", "/page", "/home"]) {
      tab.back();
      assert.equal(tab.address, href);
    }
    for (const href of ["/page", "/b", "/c"]) {
      tab.forward();
      assert.equal(tab.address, href);
    }
  });

  it("Forward steps over nested modals' entries together", () => {
    const under = modal(1);
    const over = modal(2);
    under.close = ((close) => () => (over.close(), close()))(under.close);
    tab.follow(under, "/next");
    tab.back();
    assert.equal(tab.at, 1);
    tab.forward();
    assert.equal(tab.address, "/next");
  });

  it("Forward after closing with Back or X stays on the page", () => {
    for (const how of ["back", "close"] as const) {
      tab = new FakeTab();
      const m = modal();
      if (how === "back") tab.back();
      else m.close();
      tab.settle();
      for (let i = 0; i < 2; i++) {
        tab.forward();
        assert.equal(tab.at, 1, how);
      }
      // And modals still work afterwards.
      const again = modal();
      tab.back();
      assert.equal(again.open, false, how);
      assert.equal(tab.at, 1, how);
    }
  });

  it("Forward after closing one nested modal leaves the others open", () => {
    const farming = modal(1);
    const goals = modal(2);
    const configure = modal(3);
    tab.back();
    assert.equal(configure.open, false);
    tab.forward();
    assert.deepEqual([farming.open, goals.open], [true, true]);
    assert.equal(tab.at, 3);

    tab.back();
    tab.back();
    assert.deepEqual([farming.open, goals.open], [false, false]);
    // Nothing follows these entries, so Forward has nowhere to go.
    tab.forward();
    assert.equal(tab.at, 1);
  });

  it("a link to the current page leaves no extra Back", () => {
    const m = modal();
    tab.settle();
    tab.history.onLink();
    m.close();
    tab.entries[tab.at] = { href: "/page", depth: 0 };
    tab.history.onNavigate("/page", false);
    tab.settle();
    assert.equal(tab.at, 1);
  });

  it("jumping past the page does not rewrite the address there", () => {
    const m = modal();
    tab.settle();
    tab.at = 0;
    tab.history.onPop();
    tab.settle();
    assert.equal(m.open, false);
    assert.equal(tab.entries[0].href, "/home");
  });
});

/**
 * Account-synced documents (design: docs/design/account-sync.md).
 *
 * A synced data type is one `SyncedDocSpec`. `createSyncedDoc` owns
 * everything about timing and accounts, so specs and pages never do:
 *
 * - **Slots per account.** Data lives at `lk:<key>:<accountId|guest>`.
 *   Every write names the account it belongs to and touches only that slot.
 * - **One request at a time.** Reads and writes run through a single queue,
 *   so an older response can never land after a newer one.
 * - **The server decides conflicts.** Writes carry `baseRev`. A 409 returns
 *   the server copy, which `spec.merge` combines with local edits against
 *   the stored base.
 * - **Only the user sends.** Edits leave the device on `commit` (Save),
 *   `resolve("local")`, or `adoptGuest` — never because a read happened.
 *   A read merges unsent edits onto the newer server copy and leaves them
 *   unsent (`dirty`) for the user to review and save.
 * - **The server confirms the account.** GET echoes the session's account and
 *   POST sends the expected one. A response for a different account is
 *   dropped, and the server refuses a write for one.
 */

import { writable, type Readable } from "svelte/store";
import { decideReconcile } from "#lib/sync/reconcile.js";
import {
  answerAsk,
  askBaseOf,
  baseOf,
  decodeSlot as decodeStoredSlot,
  emptySlot as emptySlotOf,
  revOf,
  tracked,
  withoutAsk,
  type Ask,
  type SyncSlot,
} from "#lib/sync/slot.js";
import type { SlotStorage } from "#lib/sync/storage.js";
import type { SyncTransport } from "#lib/sync/transport.js";

/** `merge` asks the user instead of choosing (roster conflict prompt). */
export type MergeResult<T> = T | "ask";

export type SyncedDocSpec<T> = {
  /** Slot name. Stored as `lk:<key>:<accountId|guest>`. */
  key: string;
  /** Account-document route (`#lib/server/account-doc.js`). */
  endpoint: string;
  /** The route's body field (`goals`, `roster`). */
  field: string;
  /** Bump when `T` changes shape. `parse` must accept every older version. */
  schemaVersion: number;
  empty(): T;
  /** Untrusted stored JSON → T. Drops invalid parts, never throws. */
  parse(raw: unknown): T;
  /** What the route accepts for `field`. */
  toWire(data: T): unknown;
  /**
   * Untrusted server `field` → T. `local` supplies device-only parts the
   * server does not store (a selection, for example).
   */
  fromWire(wire: unknown, local: T): T;
  /** Sync-relevant equality (ignores device-only parts). */
  equal(a: T, b: T): boolean;
  /**
   * Three-way merge after the server copy moved. `base` is the last copy
   * both sides agreed on, or null when the server never had one.
   * `attachmentPending`: sending the result also replaces what an attachment
   * covers, which `remote` doesn't show.
   */
  merge(
    base: T | null,
    local: T,
    remote: T,
    attachmentPending?: boolean,
  ): MergeResult<T>;
  /**
   * Save during `ask` keeps this device's copy and sends it. The default.
   * Set false when that replacement must wait for `resolve` (goals over the
   * cap: the editors show a choice, and Save must not pick a side).
   */
  saveAnswersAsk?: boolean;
};

export type SyncStatus =
  /** Guest: stored on this device only. */
  | "local"
  | "loading"
  | "synced"
  /** Local edits the server has not accepted (`error` says why, if failed). */
  | "dirty"
  | "saving"
  /** The last read failed. Edits stay on the device until the user saves. */
  | "offline"
  /** `merge` needs the user. Answer with `resolve`. */
  | "ask";

export type SyncView<T> = {
  /** `setAccount` has run: `data` is this account's own copy, not a placeholder. */
  ready: boolean;
  /** Account this view's slot belongs to. `null` is the guest slot. */
  account: string | null;
  data: T;
  /** The server revision this copy was last in step with, if any. */
  rev: string | null;
  status: SyncStatus;
  /** Stored edits the server has not accepted (also while `offline`). */
  dirty: boolean;
  /**
   * Signed in: browser storage refused the newest copy, so until the server
   * has it, closing the tab loses it. A guest's refused write is in `error`.
   */
  unstored: boolean;
  error: string | null;
  /** While `status` is `ask`: the copy the user is choosing against. */
  remote: T | null;
  /**
   * Where `remote` came from: the server, or this device's newer stored copy
   * (a draft saved over edits made elsewhere on the device).
   */
  remoteSource: "server" | "device" | null;
};

/**
 * What a save did. `account` is the slot that was written, so a caller can
 * compare it with the account it sees now instead of one captured beforehand.
 */
export type CommitResult =
  /**
   * Guest: stored on this device only. `stored` is false when browser
   * storage refused the write (full, blocked): the edit lives in this tab
   * only and is lost on reload. The view's `error` says so until a write
   * succeeds.
   */
  | { status: "local"; stored: boolean }
  /**
   * The server accepted this save. `omitted` names attached fields it could
   * not store.
   */
  | { status: "sent"; rev: string; omitted?: string[] }
  /**
   * The server did not accept it. `stored` is false when browser storage
   * refused it too: the edit lives in this tab only and is lost on reload.
   */
  | { status: "unsent"; stored: boolean; error: string | null }
  /** The spec asked the user; the popup takes over. */
  | { status: "ask" }
  /** Nothing to send. */
  | { status: "unchanged" };

/** View error for a guest save that browser storage refused. */
export const GUEST_STORAGE_ERROR =
  "Couldn't save to this browser (storage full or blocked) — changes will be lost on reload. Free up space and save again.";

export type CommitOutcome = CommitResult & { account: string | null };

/**
 * The save is kept somewhere that survives a reload: the server took it, or
 * (guest) browser storage did. `unsent` is not synced, whether or not this
 * device stored it.
 */
export function isSaved(result: CommitResult): boolean {
  return (
    result.status === "sent" || (result.status === "local" && result.stored)
  );
}

export interface SyncedDoc<T> {
  readonly view: Readable<SyncView<T>>;
  /**
   * The signed-in account (`null` = guest). Called from the layout session
   * effect only. Work queued for other accounts writes only their slots.
   */
  setAccount(id: string | null): void;
  /**
   * Save: store `next` for the active account and send it. The only way
   * edits leave the device (with `resolve("local")` and `adoptGuest`).
   * `commit(get(view).data)` sends edits that are already unsent.
   *
   * `basedOn` is the view data a page draft started from; it defaults to
   * the data this tab last showed. If the slot moved since (another surface
   * or tab saved, or a read landed), the draft is merged onto the current
   * data with `spec.merge` instead of replacing it.
   *
   * Saving while status is `ask` answers it: this copy wins, unless the
   * spec sets `saveAnswersAsk: false`. Then Save leaves the question open.
   *
   * `attach` adds fields to the body of the next write (the GOOD inventory
   * beside the roster). It forces that write even when `next` equals the
   * stored copy, and stays on the slot until the server accepts it.
   *
   * The promise settles when this save's chain finishes (a conflict merges
   * and pushes again), not when the first push returns. A later save that
   * sends this one's data resolves it with that result.
   */
  commit(
    next: T,
    opts?: { basedOn?: T; attach?: Record<string, unknown> },
  ): Promise<CommitOutcome>;
  /**
   * Re-read the server copy (visibility change, retry button). Never sends:
   * unsent edits are merged onto the server copy and stay unsent.
   */
  refresh(): Promise<void>;
  /**
   * Answers status `ask`: keep this device's copy, or take the server's.
   * "Keep mine" sends, so it returns the same outcome as `commit`.
   * `expected` is the other copy the user was shown. A conflict that
   * replaced it is left unanswered.
   */
  resolve(choice: "local" | "remote", expected?: T): Promise<CommitOutcome>;
  /**
   * Replace the active account's copy with the guest slot's (the roster
   * "upload this device" choice). The only cross-account copy. Callers
   * decide when: after the user chose it, or when the account has no
   * server copy. Returns the same outcome as `commit`.
   */
  adoptGuest(): Promise<CommitOutcome>;
  /**
   * The account no longer exists: make its copy on this device the guest's
   * and drop its slot. A different guest copy is merged or asked about, never
   * replaced. Runs after saves already queued, so none can store the slot
   * again. Resolves false and keeps the account's slot when the guest slot
   * can't be stored or already holds an unanswered question.
   */
  releaseToGuest(account: string): Promise<boolean>;
  /**
   * Remove `account`'s copy from this device, unsent edits included (the
   * player signed out). Work already queued for it can't store it again.
   */
  discard(account: string): Promise<void>;
  /**
   * Remove every account's copy but the active one's. A copy with unsent
   * edits stays: its session ended without the player signing out, and
   * nothing else has those edits.
   */
  forgetOthers(): Promise<void>;
  /** Resolves when queued work has finished. */
  idle(): Promise<void>;
  /** Stop watching other tabs. */
  dispose(): void;
}

export type SyncedDocDeps = {
  storage: SlotStorage;
  transport: SyncTransport;
  /** 409 → merge → retry rounds before giving up for now. */
  maxConflictRetries?: number;
  /** Every request outcome and reconcile rule, for debugging and tests. */
  trace?: (event: SyncTraceEvent) => void;
};

export type SyncTraceEvent = {
  /** The spec's `key`. */
  doc: string;
  account: string;
  step: "read" | "write" | "reconcile";
  /** The outcome, or the reconcile rule that fired. */
  detail: string;
};

/** Typed identity for specs, so a spec is checked where it is declared. */
export function defineSyncedDocSpec<T>(
  spec: SyncedDocSpec<T>,
): SyncedDocSpec<T> {
  return spec;
}

/**
 * An attachment with a new id. The server knows a repeat by it: a write can be
 * sent again after its reply was lost, or by another tab.
 */
const withNewId = (attach: Record<string, unknown>) => ({
  ...attach,
  attachId: crypto.randomUUID(),
});

/** Per-account request state. Never persisted. */
type Transient<T> = {
  busy: "read" | "write" | null;
  /** A read finished since this account became active. */
  loaded: boolean;
  error: string | null;
  offline: boolean;
  ask: Ask<T> | null;
};

export function createSyncedDoc<T>(
  spec: SyncedDocSpec<T>,
  deps: SyncedDocDeps,
): SyncedDoc<T> {
  const { storage, transport } = deps;
  const maxConflictRetries = deps.maxConflictRetries ?? 3;
  const emit = (event: Omit<SyncTraceEvent, "doc">) =>
    deps.trace?.({ doc: spec.key, ...event });

  const slots = new Map<string, SyncSlot<T>>();
  const transients = new Map<string, Transient<T>>();
  /** `undefined` until the layout knows the session. */
  let active: string | null | undefined = undefined;
  /**
   * Guest data an account took while storage refused the account's slot, so
   * the guest slot still holds it. Emptied once the server has the data, or
   * a later read would offer it again and bring back goals removed since.
   * Dropped when another tab's slot replaces the account's: that copy may not
   * have the guest data.
   */
  const guestOwed = new Map<string, T>();
  let queue: Promise<void> = Promise.resolve();
  /** Extra body fields for an account's next write. Memory only. */
  const attachments = new Map<string, Record<string, unknown>>();
  /**
   * Writes that got no answer, with the revision they were sent against. The
   * server may have stored one (a timeout after the commit). Memory only.
   * `kept`: storage holds a copy made from it, so another tab's edits are
   * made from it too.
   */
  const unanswered = new Map<
    string,
    { data: T; baseRev: string | null; kept: boolean }[]
  >();
  /**
   * The write in flight. `orphaned`: the slot no longer builds on it, since
   * that copy was replaced by one made without it, or removed.
   */
  let sending: { account: string; kept: boolean; orphaned: boolean } | null =
    null;
  /**
   * Saves waiting for a push that has not started. A push collects them when
   * it begins; a follow-up push keeps the ones it was given and leaves newer
   * saves for their own push.
   */
  const pendingTokens = new Map<string, Token[]>();

  /** One save's promise. Settled once, by the push that finishes its chain. */
  type Token = {
    account: string;
    done: boolean;
    resolve: (result: CommitOutcome) => void;
  };

  function addToken(account: string): Promise<CommitOutcome> {
    const list = pendingTokens.get(account) ?? [];
    let resolve!: (result: CommitOutcome) => void;
    const promise = new Promise<CommitOutcome>((settle) => {
      resolve = settle;
    });
    list.push({ account, done: false, resolve });
    pendingTokens.set(account, list);
    return promise;
  }

  function takeTokens(account: string): Token[] {
    const list = pendingTokens.get(account) ?? [];
    pendingTokens.set(account, []);
    return list;
  }

  function settle(tokens: Token[], result: CommitResult): void {
    for (const token of tokens) {
      if (token.done) continue;
      token.done = true;
      token.resolve({ ...result, account: token.account });
    }
  }

  const unsent = (account: string, error: string | null): CommitResult => ({
    status: "unsent",
    stored: !unstored.has(slotKey(account)),
    error,
  });

  /** A push ended without a write: already accepted, asking, or still unsent. */
  function settleIdle(account: string, tokens: Token[]): void {
    if (tokens.length === 0) return;
    if (stateOf(account).ask) {
      settle(tokens, { status: "ask" });
      return;
    }
    const rev = revOf(slotOf(account).server);
    if (!slotOf(account).dirty && rev) {
      settle(tokens, { status: "sent", rev });
      return;
    }
    settle(tokens, unsent(account, stateOf(account).error));
  }

  /** Queue a push and resolve when that save's chain finishes. */
  function send(account: string): Promise<CommitOutcome> {
    const result = addToken(account);
    void enqueue(() => push(account, 0, null));
    return result;
  }

  const view = writable<SyncView<T>>({
    ready: false,
    account: null,
    data: spec.empty(),
    rev: null,
    status: "loading",
    dirty: false,
    unstored: false,
    error: null,
    remote: null,
    remoteSource: null,
  });

  const slotKey = (account: string | null) =>
    `lk:${spec.key}:${account ?? "guest"}`;

  // ── Slots ────────────────────────────────────────────────────────────────

  const emptySlot = (): SyncSlot<T> =>
    emptySlotOf(spec.empty(), spec.schemaVersion);
  const decodeSlot = (raw: unknown): SyncSlot<T> =>
    decodeStoredSlot(raw, spec.parse, spec.empty, spec.schemaVersion);

  /** Stored JSON this tab last wrote or saw per slot key. */
  const lastSeen = new Map<string, string>();
  /** Slots whose newest copy storage refused: they live in this tab only. */
  const unstored = new Set<string>();

  /**
   * The slot every decision starts from. Another tab may have stored a newer
   * copy whose `storage` event has not arrived yet; that copy wins, so a
   * merge or a clean server copy never lands on top of edits it never saw.
   * Unchanged storage keeps memory in charge (a failed write stays here).
   */
  function slotOf(account: string | null): SyncSlot<T> {
    const key = slotKey(account);
    const raw = storage.read(key);
    const json = raw === null ? null : JSON.stringify(raw);
    let slot = slots.get(key);
    // Stored before and gone now: another tab removed it (it signed out), and
    // its storage event is still on the way. Storing this copy would undo that.
    const removed = json === null && lastSeen.has(key);
    if (!slot || removed || (json !== null && json !== lastSeen.get(key))) {
      if (slot && account !== null) displace(account, removed);
      slot = decodeSlot(raw);
      slots.set(key, slot);
      unstored.delete(key);
      if (json !== null) lastSeen.set(key, json);
      else lastSeen.delete(key);
      if (account !== null) guestOwed.delete(account);
      rememberStored(account, slot);
    }
    return slot;
  }

  /**
   * A slot just read from storage. Its question and attachment become this
   * tab's, so a reload still asks and still retries the inventory write.
   */
  function rememberStored(account: string | null, slot: SyncSlot<T>): void {
    if (account !== null) {
      if (slot.attach) attachments.set(account, slot.attach);
      else attachments.delete(account);
    }
    transients.set(slotKey(account), {
      ...stateOf(account),
      ask: slot.ask ?? null,
    });
  }

  /**
   * Memory first. Returns whether storage kept the copy. A failed write still
   * updates this tab, and is not proof the value will be there after reload.
   */
  function storeSlot(account: string | null, slot: SyncSlot<T>): boolean {
    const key = slotKey(account);
    slots.set(key, slot);
    const stored = storage.write(key, slot);
    if (stored) {
      unstored.delete(key);
      lastSeen.set(key, JSON.stringify(slot));
      if (account !== null)
        for (const sent of unanswered.get(account) ?? []) sent.kept = true;
    } else {
      unstored.add(key);
    }
    publish(account);
    return stored;
  }

  // ── Transient state + view ───────────────────────────────────────────────

  function stateOf(account: string | null): Transient<T> {
    const key = slotKey(account);
    let state = transients.get(key);
    if (!state) {
      state = {
        busy: null,
        loaded: false,
        error: null,
        offline: false,
        ask: null,
      };
      transients.set(key, state);
    }
    return state;
  }

  function setState(account: string | null, patch: Partial<Transient<T>>) {
    transients.set(slotKey(account), { ...stateOf(account), ...patch });
    publish(account);
  }

  /** Store a guest slot and its storage warning in one publish. */
  function storeGuestSlot(
    slot: SyncSlot<T>,
    patch: Partial<Transient<T>> = {},
  ): boolean {
    const key = slotKey(null);
    slots.set(key, slot);
    const stored = storage.write(key, slot);
    transients.set(key, {
      ...stateOf(null),
      ...patch,
      error: stored ? null : GUEST_STORAGE_ERROR,
    });
    if (stored) lastSeen.set(key, JSON.stringify(slot));
    publish(null);
    return stored;
  }

  function statusOf(account: string | null): SyncStatus {
    const state = stateOf(account);
    if (state.ask) return "ask";
    if (account === null) return "local";
    if (state.busy === "read" || !state.loaded) return "loading";
    if (state.busy === "write") return "saving";
    if (state.offline) return "offline";
    return slotOf(account).dirty ? "dirty" : "synced";
  }

  /** What this tab last showed: the default base of a `commit`. */
  let shown: { account: string | null; data: T } | null = null;

  /** Only the active account is ever shown. */
  function publish(account: string | null): void {
    if (account !== active) return;
    const data = slotOf(account).data;
    const state = stateOf(account);
    shown = { account, data };
    view.set({
      ready: true,
      account,
      data,
      rev: revOf(slotOf(account).server),
      status: statusOf(account),
      dirty: account !== null && slotOf(account).dirty,
      unstored: unstored.has(slotKey(account)),
      error: state.error,
      remote: state.ask?.remote ?? null,
      remoteSource: state.ask?.source ?? null,
    });
  }

  // ── Queue ────────────────────────────────────────────────────────────────

  function enqueue(task: () => Promise<void>): Promise<void> {
    const run = queue.then(task).catch((err: unknown) => {
      console.error(`[sync:${spec.key}] task failed:`, err);
    });
    queue = run;
    return run;
  }

  /**
   * `carried` null: this push collects saves still waiting (a new send).
   * An array: a follow-up for those saves only. A read passes `[]`.
   */
  function schedulePush(
    account: string,
    attempt: number,
    carried: Token[] | null,
  ): void {
    void enqueue(() => push(account, attempt, carried));
  }

  // ── Reconcile a server copy into an account's slot ──────────────────────

  /**
   * Another tab's copy is about to replace this tab's. If storage had refused
   * this tab's, the other copy was made without it: what the other copy lacks
   * was never there, not removed. Sends it doesn't build on are forgotten, or
   * confirming one would delete that data from the server on the next save.
   * Nothing builds on a copy that was `removed`.
   */
  function displace(account: string, removed: boolean): void {
    if (!removed && !unstored.has(slotKey(account))) return;
    const builtOn = (sent: { kept: boolean }) => sent.kept && !removed;
    unanswered.set(account, (unanswered.get(account) ?? []).filter(builtOn));
    if (sending?.account === account && !builtOn(sending))
      sending.orphaned = true;
  }

  /**
   * Remember a write that failed: the server may have stored it anyway.
   */
  function rememberUnanswered(
    account: string,
    data: T,
    baseRev: string | null,
    kept: boolean,
  ): void {
    const known = (unanswered.get(account) ?? []).filter(
      (sent) => sent.baseRev === baseRev && !spec.equal(sent.data, data),
    );
    unanswered.set(account, [...known, { data, baseRev, kept }]);
  }

  /**
   * The server holds a write that got no answer: that copy is the agreed one,
   * as if the reply had arrived. Without this, edits made since would merge
   * against the older base, and a removal or an undo would come back.
   * Not while an attachment is pending (the copy says nothing about it) or a
   * question is open.
   */
  function confirmUnanswered(
    account: string,
    wire: unknown,
    rev: string | null,
  ): void {
    const sent = unanswered.get(account);
    if (!sent || wire === null || rev === null) return;
    const slot = slotOf(account);
    if (!slot.dirty || slot.ask || attachments.has(account)) return;
    const remote = spec.fromWire(wire, slot.data);
    const stored = sent.some(
      ({ data, baseRev }) =>
        baseRev === revOf(slot.server) && spec.equal(data, remote),
    );
    if (!stored) return;
    unanswered.delete(account);
    storeSlot(account, { ...slot, server: tracked(remote, rev) });
  }

  /**
   * Fold a server copy into the slot. The decision is `decideReconcile`
   * (`reconcile.ts`); this applies it. A read passes `continueSave: null`
   * and never sends on its own; a rejected save passes its retry count.
   */
  function reconcile(
    account: string,
    wire: unknown,
    rev: string | null,
    continueSave: number | null,
    carried: Token[],
  ): void {
    confirmUnanswered(account, wire, rev);
    const plan = decideReconcile(spec, {
      slot: slotOf(account),
      // Only the active account may be offered the guest slot. A response
      // for anyone else still updates that account, and does not read or
      // clear the guest document (it may now be the signed-out user's).
      guest: account === active ? slotOf(null) : null,
      wire,
      rev,
      continueSave,
      attachmentPending: attachments.has(account),
    });
    emit({ account, step: "reconcile", detail: plan.rule });
    // A plan that names a slot or a question replaces the stored question.
    // `server-unmoved` names neither, so an open question stays until answered.
    // An open device question is never replaced: its other copy exists only
    // here. It keeps its own server state, so answering it merges with this
    // server copy on the next write.
    if (plan.slot || plan.ask) {
      const current = slotOf(account);
      const ask = current.ask?.source === "device" ? current.ask : plan.ask;
      const base = plan.slot ?? current;
      const next = ask ? { ...base, ask } : withoutAsk(base);
      const wrote = storeSlot(account, next);
      if (plan.clearGuest && !wrote) guestOwed.set(account, slotOf(null).data);
      // The guest copy is the only other durable copy. Drop it only after
      // the destination write landed.
      if (plan.clearGuest && wrote) storeSlot(null, emptySlot());
      setState(account, { ask });
    }
    if (plan.push !== null) schedulePush(account, plan.push, carried);
    else settleIdle(account, carried);
  }

  // ── Tasks (run only from the queue) ──────────────────────────────────────

  /**
   * A server copy answers the slot it was asked for only while the slot's
   * server revision has not moved. Another tab shares the slot and its own
   * queue: if it read or wrote meanwhile, it already knows a server state at
   * least as recent, and the older copy would read as removed edits.
   */
  function serverViewMoved(account: string, askedAt: string | null): boolean {
    return revOf(slotOf(account).server) !== askedAt;
  }

  async function pull(account: string): Promise<void> {
    // The cookie now belongs to someone else. Their own read is queued.
    if (account !== active) return;
    const askedAt = revOf(slotOf(account).server);
    setState(account, { busy: "read" });
    const res = await transport.read();
    setState(account, { busy: null });
    if (res.status === "error") {
      emit({ account, step: "read", detail: `error: ${res.message}` });
      setState(account, { loaded: true, offline: true, error: res.message });
      return;
    }
    // Another session answered. The account switch queues its own read.
    if (res.account !== null && res.account !== account) {
      emit({ account, step: "read", detail: "other-session" });
      return;
    }
    setState(account, { loaded: true, offline: false, error: null });
    if (
      serverViewMoved(account, askedAt) &&
      res.rev !== revOf(slotOf(account).server)
    ) {
      emit({ account, step: "read", detail: "stale" });
      return;
    }
    emit({ account, step: "read", detail: `ok ${res.rev}` });
    if (account !== active) emit({ account, step: "read", detail: "inactive" });
    reconcile(account, res.wire, res.rev, null, []);
  }

  async function push(
    account: string,
    attempt: number,
    carried: Token[] | null,
  ): Promise<void> {
    // null collects saves queued since the last push. A follow-up keeps only
    // the saves it was given, so a newer save is resolved by its own push.
    const tokens = carried ?? takeTokens(account);
    try {
      // Pushing needs this account's cookie. The slot stays dirty until then.
      if (account !== active) {
        settle(tokens, unsent(account, null));
        return;
      }
      const slot = slotOf(account);
      if (!slot.dirty || stateOf(account).ask) {
        settleIdle(account, tokens);
        return;
      }

      const sent = slot.data;
      const attach = attachments.get(account);
      const askedAt = revOf(slot.server);
      const send = {
        account,
        kept: !unstored.has(slotKey(account)),
        orphaned: false,
      };
      sending = send;
      setState(account, { busy: "write" });
      const res = await transport.write(
        spec.toWire(sent),
        revOf(slot.server),
        account,
        attach,
      );
      // Notices a copy another tab changed, before its storage event arrives.
      slotOf(account);
      sending = null;
      setState(account, { busy: null });

      if (res.status === "written") {
        emit({ account, step: "write", detail: `written ${res.rev}` });
        let now = slotOf(account);
        // Another tab already recorded a newer server revision. Keep that
        // merge base; this response is for an older write.
        if (
          serverViewMoved(account, askedAt) &&
          res.rev !== revOf(now.server)
        ) {
          emit({ account, step: "write", detail: "written: stale" });
          settle(tokens, unsent(account, null));
          return;
        }
        // A commit during this write may have replaced the attachment.
        // Drop it only when it is still the one this request carried.
        // Compared by content: another tab storing the slot makes a new object.
        const waiting = JSON.stringify(attachments.get(account));
        if (waiting === JSON.stringify(attach)) attachments.delete(account);
        // An open question may hold it for the saved copy: it has been sent.
        const { ask } = now;
        if (
          attach &&
          ask?.source === "device" &&
          JSON.stringify(ask.attach) === JSON.stringify(attach)
        ) {
          now = { ...now, ask: { ...ask, attach: null } };
          storeSlot(account, now);
          setState(account, { ask: now.ask });
        }
        // The accepted copy is news to the slot, like any other server copy.
        if (send.orphaned) {
          const wire = "wire" in res ? res.wire : spec.toWire(sent);
          setState(account, { offline: false, error: null });
          reconcile(account, wire, res.rev, null, tokens);
          return;
        }
        // Same document, but an attachment queued in flight has not been sent.
        const edited = !spec.equal(now.data, sent);
        const written = "wire" in res ? spec.fromWire(res.wire, sent) : sent;
        const dirty =
          (edited && !spec.equal(now.data, written)) ||
          attachments.has(account);
        setState(account, { offline: false, error: null });
        // Edits made while this was in flight wait for their own Save. A
        // device question asked meanwhile is not answered by this write.
        const stored = {
          ...(now.ask?.source === "device" ? now : withoutAsk(now)),
          data: edited || now.ask?.source === "device" ? now.data : written,
          server: tracked(written, res.rev),
          dirty,
        };
        if (attachments.has(account)) stored.attach = attachments.get(account);
        else delete stored.attach;
        storeSlot(account, stored);
        const taken = guestOwed.get(account);
        guestOwed.delete(account);
        // Not when the guest slot has changed since, or holds a second copy
        // in an open question: that data is new.
        const guest = slotOf(null);
        if (taken !== undefined && !guest.ask && spec.equal(guest.data, taken))
          storeSlot(null, emptySlot());
        settle(tokens, {
          status: "sent",
          rev: res.rev,
          ...(res.omitted ? { omitted: res.omitted } : {}),
        });
        return;
      }
      if (res.status === "conflict") {
        if (attempt >= maxConflictRetries) {
          emit({ account, step: "write", detail: "conflict: gave up" });
          setState(account, { error: "Sync conflict — try again" });
          settle(tokens, unsent(account, "Sync conflict — try again"));
          return;
        }
        // Another tab moved the slot past the copy this rejection carries:
        // retry on what it learned instead of merging an older copy.
        if (serverViewMoved(account, revOf(slot.server))) {
          emit({ account, step: "write", detail: "conflict: stale, retry" });
          schedulePush(account, attempt + 1, tokens);
          return;
        }
        emit({ account, step: "write", detail: `conflict ${res.rev}` });
        reconcile(account, res.wire, res.rev, attempt + 1, tokens);
        return;
      }
      emit({ account, step: "write", detail: `error: ${res.message}` });
      if (!send.orphaned) rememberUnanswered(account, sent, askedAt, send.kept);
      setState(account, { error: res.message });
      settle(tokens, unsent(account, res.message));
    } catch (err) {
      sending = null;
      const message = err instanceof Error ? err.message : "Sync failed";
      setState(account, { busy: null, error: message });
      settle(tokens, unsent(account, message));
      throw err;
    }
  }

  // ── Other tabs ───────────────────────────────────────────────────────────

  const unwatch = storage.watch((key, value) => {
    if (!key.startsWith(`lk:${spec.key}:`)) return;
    const account = key.slice(slotKey("").length);
    displace(account, value === null);
    const slot = decodeSlot(value);
    slots.set(key, slot);
    unstored.delete(key);
    guestOwed.delete(account);
    if (value === null) lastSeen.delete(key);
    else lastSeen.set(key, JSON.stringify(value));
    if (active !== undefined && key === slotKey(active)) {
      rememberStored(active, slot);
      publish(active);
    }
  });

  function requireActive(): string | null {
    if (active === undefined) {
      throw new Error(`[sync:${spec.key}] setAccount must run first`);
    }
    return active;
  }

  /** The guest slot after it takes `data`, keeping a guest copy that differs. */
  function guestSlotWith(data: T, guest: SyncSlot<T>): SyncSlot<T> {
    if (spec.equal(guest.data, spec.empty()) || spec.equal(guest.data, data)) {
      return { ...guest, data };
    }
    const merged = spec.merge(null, data, guest.data);
    if (merged !== "ask") return { ...guest, data: merged };
    const ask: Ask<T> = {
      source: "device",
      remote: guest.data,
      server: guest.server,
      dirty: false,
      base: null,
    };
    return { ...guest, data, ask };
  }

  /**
   * The player chose this device's copy over the server's, so what waits with
   * it replaces the server's too, even if an earlier send already arrived.
   */
  function chosenOver(account: string, ask: Ask<T>): void {
    const attach = attachments.get(account);
    if (attach && ask.source === "server")
      attachments.set(account, withNewId(attach));
  }

  function forget(account: string): void {
    const key = slotKey(account);
    displace(account, true);
    storage.remove(key);
    slots.delete(key);
    lastSeen.delete(key);
    unstored.delete(key);
    transients.delete(key);
    attachments.delete(account);
    guestOwed.delete(account);
  }

  /** Accounts, other than the active one, with nothing here left to send. */
  function forgetSent(): void {
    const prefix = slotKey("");
    for (const key of storage.keys?.(prefix) ?? []) {
      const account = key.slice(prefix.length);
      if (key === slotKey(null) || account === active) continue;
      if (!slotOf(account).dirty) forget(account);
    }
  }

  // ── Public surface ───────────────────────────────────────────────────────

  return {
    view: { subscribe: view.subscribe },

    setAccount(id) {
      if (id === active) return;
      active = id;
      // The watcher may have cached this slot while another account was
      // active. Its question and attachment become this tab's again.
      rememberStored(id, slotOf(id));
      // The server copy may have moved while this account was inactive.
      if (id !== null)
        transients.set(slotKey(id), { ...stateOf(id), loaded: false });
      publish(id);
      if (id !== null) void enqueue(() => pull(id));
    },

    commit(next, opts) {
      const account = requireActive();
      let slot = slotOf(account);
      // Guests have device questions too. Ignoring them lets Save drop the
      // other copy while the in-memory question stays open.
      let pendingAsk = stateOf(account).ask ?? slot.ask;
      // Without a draft base, the edit was made from what this tab showed.
      const basedOn =
        opts?.basedOn ?? (shown?.account === account ? shown.data : undefined);
      if (
        account === null &&
        pendingAsk?.source === "device" &&
        spec.saveAnswersAsk === false &&
        basedOn !== undefined &&
        !spec.equal(basedOn, slot.data)
      ) {
        // Another tab opened a question while this draft was being edited.
        // Keep the opposite side if we edited the question's remote copy.
        if (spec.equal(basedOn, pendingAsk.remote)) {
          pendingAsk = { ...pendingAsk, remote: slot.data };
        } else {
          // Rebase onto the stored draft before trying the other side.
          const rebased = spec.merge(basedOn, next, slot.data);
          if (rebased === "ask") {
            // Neither stored copy can be discarded to make room for a third.
            publish(account);
            return Promise.resolve({ status: "ask", account });
          }
          next = rebased;
        }
      }
      // What is already waiting belongs to the stored copy, not to `next`.
      const queued =
        account === null ? undefined : (attachments.get(account) ?? null);
      if (account !== null && opts?.attach) {
        attachments.set(
          account,
          withNewId({ ...attachments.get(account), ...opts.attach }),
        );
        slot = { ...slot, attach: attachments.get(account) };
      }
      let data = next;
      if (pendingAsk && spec.saveAnswersAsk === false) {
        // The open question stays until `resolve`, including a guest's
        // device question. A draft that now merges under the spec's limit
        // is stored; one that still asks is left open.
        const remote = pendingAsk.remote;
        // A device question keeps the copy both sides started from. The
        // editor's `basedOn` already holds its own side's additions. A guest
        // question has none, so nothing on the server counts as removed.
        const base =
          pendingAsk.source === "server"
            ? askBaseOf(slot.server, pendingAsk)
            : pendingAsk.base !== undefined
              ? pendingAsk.base
              : (opts?.basedOn ?? null);
        const merged = spec.merge(base, next, remote);
        if (merged === "ask") {
          const asked = {
            ...slot,
            data: next,
            dirty: account !== null,
            ask: pendingAsk,
          };
          if (account === null) {
            storeGuestSlot(asked, { ask: pendingAsk });
          } else {
            storeSlot(account, asked);
            setState(account, { ask: pendingAsk });
          }
          return Promise.resolve({ status: "ask", account });
        }
        setState(account, { ask: null });
        const server =
          pendingAsk.source === "server"
            ? tracked(remote, pendingAsk.rev)
            : pendingAsk.server;
        const agreed =
          pendingAsk.source === "server" ? remote : baseOf(pendingAsk.server);
        slot = withoutAsk({
          ...slot,
          data: merged,
          server,
          dirty:
            account !== null &&
            (agreed === null || !spec.equal(merged, agreed)),
        });
        data = merged;
      } else if (pendingAsk) {
        // Saving is the user's answer to the open question: their copy wins.
        setState(account, { ask: null });
        slot = answerAsk(slot, pendingAsk, "local");
        if (account !== null) chosenOver(account, pendingAsk);
      }
      if (
        basedOn !== undefined &&
        // The branch above already merged onto the open question's copies.
        !(pendingAsk && spec.saveAnswersAsk === false) &&
        !spec.equal(basedOn, slot.data)
      ) {
        const merged = spec.merge(basedOn, next, slot.data);
        if (merged !== "ask") {
          data = merged;
        } else {
          // Keep the stored copy as the other side. Both live on the slot,
          // including for a guest, where there is no server to send to.
          const ask: Ask<T> = {
            source: "device",
            remote: slot.data,
            server: slot.server,
            dirty: slot.dirty,
            base: basedOn,
            ...(queued === undefined ? {} : { attach: queued }),
          };
          const { attach: _queued, ...rest } = slot;
          const attach = opts?.attach && withNewId(opts.attach);
          const asked = {
            ...rest,
            data: next,
            dirty: account !== null,
            ask,
            ...(attach ? { attach } : {}),
          };
          if (account !== null) {
            if (attach) attachments.set(account, attach);
            else attachments.delete(account);
          }
          if (account === null) {
            storeGuestSlot(asked, { ask });
          } else {
            storeSlot(account, asked);
            setState(account, { ask });
          }
          return Promise.resolve({ status: "ask", account });
        }
      }
      // Unsent edits are flushed even when unchanged (a retry). A write in
      // flight moves the base, so a save during it is sent after it. With no
      // agreed copy (`unseen`), there is nothing to be equal to.
      const base = baseOf(slot.server);
      const dirty =
        account !== null &&
        (slot.dirty ||
          stateOf(account).busy === "write" ||
          base === null ||
          !spec.equal(data, base) ||
          attachments.has(account));
      const saved = withoutAsk({ ...slot, data, dirty });
      if (account !== null && attachments.has(account)) {
        saved.attach = attachments.get(account);
      }
      if (account === null) {
        const stored = storeGuestSlot(saved);
        return Promise.resolve({ status: "local", stored, account });
      }
      storeSlot(account, saved);
      if (!dirty) return Promise.resolve({ status: "unchanged", account });
      setState(account, { error: null });
      return send(account);
    },

    refresh() {
      const account = requireActive();
      if (account === null) return Promise.resolve();
      return enqueue(() => pull(account));
    },

    resolve(choice, expected) {
      const account = requireActive();
      // Read storage first: another tab may have replaced the question, and
      // `slotOf` updates this tab's copy of it.
      const current = slotOf(account);
      const ask = stateOf(account).ask ?? current.ask;
      if (!ask) return Promise.resolve({ status: "unchanged", account });
      if (expected !== undefined && !spec.equal(ask.remote, expected)) {
        // Show the question that replaced it, so it can be answered.
        publish(account);
        return Promise.resolve({ status: "unchanged", account });
      }
      if (account === null && ask.source !== "device") {
        return Promise.resolve({ status: "unchanged", account });
      }
      setState(account, { ask: null });
      const answered = answerAsk(slotOf(account), ask, choice);
      if (account !== null) {
        if (answered.attach) attachments.set(account, answered.attach);
        else attachments.delete(account);
        if (choice === "local") chosenOver(account, ask);
        if (answered.attach) answered.attach = attachments.get(account);
      }
      if (account === null) {
        const stored = storeGuestSlot({ ...answered, dirty: false });
        return Promise.resolve(
          choice === "local"
            ? { status: "local", stored, account }
            : { status: "unchanged", account },
        );
      }
      storeSlot(account, answered);
      if (choice === "remote") {
        return Promise.resolve({ status: "unchanged", account });
      }
      return send(account);
    },

    adoptGuest() {
      const account = requireActive();
      if (account === null) {
        return Promise.resolve({ status: "unchanged", account });
      }
      const guest = slotOf(null);
      // An empty guest slot has nothing to upload and must not wipe this copy.
      if (spec.equal(guest.data, spec.empty())) {
        return Promise.resolve({ status: "unchanged", account });
      }
      const slot = slotOf(account);
      const wrote = storeSlot(account, {
        ...withoutAsk(slot),
        data: guest.data,
        dirty: true,
      });
      // Adopted once: another account cannot take the same data later.
      // Keep the guest slot when the destination write did not land.
      if (wrote) storeSlot(null, emptySlot());
      return send(account);
    },

    releaseToGuest(account) {
      let released = false;
      const run = enqueue(async () => {
        const guest = slotOf(null);
        // Two copies are already waiting there for an answer.
        if (guest.ask) return;
        const { data } = slotOf(account);
        if (!spec.equal(data, spec.empty())) {
          const next = guestSlotWith(data, guest);
          if (!storeGuestSlot(next, { ask: next.ask ?? null })) return;
        }
        released = true;
        forget(account);
        if (active !== account) return;
        // The session update that signs this tab out may not be here yet.
        active = null;
        publish(null);
      });
      return run.then(() => released);
    },

    discard(account) {
      if (active === account) {
        active = null;
        rememberStored(null, slotOf(null));
        publish(null);
      }
      forget(account);
      // A request in flight stores its answer when it lands.
      return enqueue(async () => {
        if (active !== account) forget(account);
      });
    },

    forgetOthers() {
      forgetSent();
      return enqueue(async () => forgetSent());
    },

    async idle() {
      // Tasks queue follow-ups (merge → push), so wait until it stops growing.
      let seen: Promise<void>;
      do {
        seen = queue;
        await seen;
      } while (seen !== queue);
    },

    dispose() {
      unwatch();
    },
  };
}

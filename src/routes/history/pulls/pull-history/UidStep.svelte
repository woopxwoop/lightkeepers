<script lang="ts">
  /** A file that doesn't say whose pulls it holds: ask which game account. */
  import { untrack, type Snippet } from "svelte";
  import type { Pull } from "#lib/pulls/pull.js";
  import { pullSpan } from "#lib/pulls/pull-view.js";
  import { isUid, uidProblem, uidServer } from "#lib/pulls/uid.js";
  import Button from "#lib/ui/components/Button.svelte";

  let {
    pulls,
    uids,
    current,
    busy,
    mismatch,
    onimport,
    onpick,
    onback,
    children,
  }: {
    pulls: readonly Pull[];
    /** Game accounts with saved pulls. */
    uids: readonly string[];
    /** The one on screen, picked to start with. */
    current: string | null;
    busy: boolean;
    /** The pulls can't be from the account last tried. */
    mismatch: boolean;
    onimport: (uid: string) => void;
    /** Another account was picked or typed. */
    onpick: () => void;
    onback: () => void;
    /** What importing does, shown above the button. */
    children: Snippet;
  } = $props();

  const OTHER = "";

  // svelte-ignore state_referenced_locally
  let picked = $state(current ?? OTHER);
  let typed = $state("");
  /** Don't complain about a UID that is still being typed. */
  let left = $state(false);

  let uid = $derived(picked === OTHER ? typed : picked);
  let problem = $derived(picked === OTHER ? uidProblem(typed) : null);
  let showProblem = $derived(
    problem !== null &&
      uid !== "" &&
      (left || uid.length >= 9 || /[^0-9]/.test(uid)),
  );
  let server = $derived(isUid(uid) ? uidServer(uid).name : "");
  let ready = $derived(isUid(uid));

  /** Only when it's the first thing asked, not after picking "Another UID". */
  function focusFirst(field: HTMLInputElement) {
    if (untrack(() => uids.length) === 0) field.focus();
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    left = true;
    if (ready && !busy && !mismatch) onimport(uid);
  }
</script>

<form onsubmit={submit}>
  <div>
    <p class="count">
      <strong>{pulls.length.toLocaleString("en-US")}</strong>
      {pulls.length === 1 ? "pull" : "pulls"}
    </p>
    <p class="span">{pullSpan(pulls)}</p>
  </div>

  {#if uids.length > 0}
    <fieldset disabled={busy}>
      <legend class="sr-only">Game account</legend>
      {#each uids as saved (saved)}
        <label class="account" class:on={picked === saved}>
          <input
            type="radio"
            name="game-account"
            value={saved}
            bind:group={picked}
            onchange={onpick}
          />
          <strong>{isUid(saved) ? uidServer(saved).name : "Unknown"}</strong>
          <span>{saved}</span>
        </label>
      {/each}
      <label class="account" class:on={picked === OTHER}>
        <input
          type="radio"
          name="game-account"
          value={OTHER}
          bind:group={picked}
          onchange={onpick}
        />
        <strong>Another UID</strong>
      </label>
    </fieldset>
  {/if}

  {#if picked === OTHER}
    <div class="field">
      <div class="field-head">
        <label for="import-uid">Genshin UID</label>
        <p id="import-uid-note" class="note" class:problem={showProblem}>
          {#if showProblem}{problem}{:else if server}Server: {server}{/if}
        </p>
      </div>
      <input
        id="import-uid"
        type="text"
        inputmode="numeric"
        autocomplete="off"
        spellcheck="false"
        disabled={busy}
        aria-invalid={showProblem}
        aria-describedby="import-uid-note"
        bind:value={typed}
        oninput={() => {
          typed = typed.trim();
          onpick();
        }}
        {@attach focusFirst}
        onblur={() => (left = true)}
      />
    </div>
  {/if}

  {#if mismatch}
    <p class="problem" role="alert">These pulls don't match this account.</p>
    <Button class="go" onclick={onback}>Choose another file</Button>
  {:else}
    {@render children()}
    <Button
      type="submit"
      variant="primary"
      class="go"
      disabled={!ready || busy}
    >
      {busy ? "Importing…" : "Import"}
    </Button>
  {/if}
</form>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .count {
    font-size: var(--text-md);
  }

  .count strong {
    margin-right: 0.15rem;
    font-family: var(--font-display);
    font-size: 1.75rem;
    font-weight: 600;
    line-height: 1.1;
    color: var(--display-color);
  }

  .span,
  .note {
    color: var(--foreground-mid);
    font-size: var(--text-sm);
  }

  fieldset {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
    gap: 0.5rem;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .account {
    display: flex;
    flex-direction: column;
    justify-content: center;
    min-height: 3.25rem;
    padding: 0.5rem 0.85rem;
    border-radius: var(--radius-md);
    background: var(--surface-quiet);
    font-size: var(--text-sm);
    cursor: pointer;
    transition: var(--control-transition);
  }

  .account:hover {
    background: color-mix(in srgb, var(--foreground-color) 12%, transparent);
  }

  .account.on {
    background: var(--display-color);
    color: var(--background-color);
  }

  .account:has(:focus-visible) {
    outline: 2px solid var(--display-color);
    outline-offset: 2px;
  }

  .account input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .account span {
    font-size: var(--text-xs);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .field label {
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .field input {
    min-height: 2.75rem;
    padding-inline: 0.85rem;
    border: var(--border-width) solid
      color-mix(in srgb, var(--foreground-color) 30%, transparent);
    border-radius: var(--radius-md);
    background: var(--surface-quiet);
    color: var(--foreground-color);
    font-family: var(--font-display);
    /* 16px stops iOS from zooming in on focus. */
    font-size: 1rem;
    font-weight: 600;
  }

  .field-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 0.75rem;
  }

  .problem {
    color: var(--foreground-color);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  @media (max-width: 640px) {
    /* Two to a row, and no gap beside the last one. */
    .account:last-child:nth-of-type(odd) {
      grid-column: 1 / -1;
    }
  }

  form :global(.go) {
    min-height: 2.75rem;
    font-size: var(--text-md);
  }
</style>

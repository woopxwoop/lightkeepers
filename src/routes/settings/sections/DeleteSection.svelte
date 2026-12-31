<script lang="ts">
  import { deleteAccount } from "#lib/app/delete-account.js";
  import Button from "#lib/ui/components/Button.svelte";
  import SettingsRow from "./SettingsRow.svelte";
  import SettingsSection from "./SettingsSection.svelte";

  /** `account` is null once it has been deleted. */
  let {
    account,
    deleting: pending = $bindable(null),
    ondeleted,
  }: {
    account: string | null;
    /** Set while a deletion of that account runs or is unconfirmed. */
    deleting?: string | null;
    ondeleted: () => void;
  } = $props();

  const CONFIRM_WORD = "delete";

  /** Account the open confirmation is for, so it never carries to another. */
  let confirmFor = $state<string | null>(null);
  let typed = $state("");
  let deleting = $state(false);
  let error = $state("");
  let notKept = $state<string[]>([]);

  const confirming = $derived(confirmFor !== null && confirmFor === account);
  const confirmed = $derived(typed.trim().toLowerCase() === CONFIRM_WORD);

  function startConfirm(target: string | null) {
    confirmFor = target;
    typed = "";
    error = "";
  }

  function cancel() {
    startConfirm(null);
    pending = null;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!account || !confirming || !confirmed || deleting) return;
    deleting = true;
    const target = account;
    pending = target;
    error = "";
    const result = await deleteAccount(target);
    deleting = false;
    if (result.status === "deleted") {
      notKept = result.notKept;
      ondeleted();
      return;
    }
    if (result.status !== "unknown") pending = null;
    // Another account's confirmation is open by now: this isn't about it.
    if (confirmFor !== target) return;
    if (result.status === "sign-in-again") {
      error =
        "Nothing was deleted. You need to have signed in within the last day: sign out, sign back in, then try again.";
    } else if (result.status === "unknown") {
      error =
        "Connection lost, so your account may or may not be deleted. Try again when you’re online.";
    } else {
      error =
        "Something went wrong and your account was not deleted. Try again.";
    }
  }
</script>

<SettingsSection id="delete" title="Delete account">
  {#if !account}
    <p class="delete-note" role="status">
      {#if notKept.length === 0}
        Your account was deleted. This browser still has your characters,
        planner goals and ignored characters.
      {:else}
        Your account was deleted, but this browser couldn’t keep the account’s
        {notKept.join(", ")}.
        {#if notKept.includes("characters")}
          If you have a GOOD export, you can import it again.
        {/if}
      {/if}
    </p>
  {:else}
    <SettingsRow
      wide
      label="Delete your account"
      hint="Deletes your account and the characters, weapons, artifacts, materials, achievements, battles, planner goals and ignored characters synced to it. This browser keeps only your characters, planner goals and ignored characters."
    >
      {#if !confirming}
        <button
          type="button"
          class="delete-button"
          onclick={() => startConfirm(account)}>Delete account…</button
        >
      {/if}
    </SettingsRow>
    {#if confirming}
      <form class="confirm" onsubmit={submit}>
        <label class="delete-note" for="delete-confirm">
          This can’t be undone. Type <strong>{CONFIRM_WORD}</strong> to confirm.
        </label>
        <div class="confirm-row">
          <!-- svelte-ignore a11y_autofocus -->
          <input
            id="delete-confirm"
            class="confirm-input"
            type="text"
            autocomplete="off"
            autocapitalize="none"
            spellcheck="false"
            autofocus
            disabled={deleting}
            bind:value={typed}
          />
          <Button disabled={deleting} onclick={cancel}>Keep account</Button>
          <button
            type="submit"
            class="delete-button"
            disabled={!confirmed || deleting}
            >{deleting ? "Deleting…" : "Delete account"}</button
          >
        </div>
      </form>
    {/if}
    {#if confirming && error}
      <p class="delete-note" role="alert">{error}</p>
    {/if}
  {/if}
</SettingsSection>

<style>
  .confirm {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .confirm-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
  }

  .confirm-input {
    flex: 1 1 10rem;
    min-width: 0;
    padding: 0.35rem 0.7rem;
    border: var(--border-width) solid rgba(255, 255, 255, 0.25);
    border-radius: var(--radius-md);
    background: var(--background-color);
    color: var(--foreground-color);
    /* 16px stops iOS from zooming in on focus. */
    font-size: 1rem;
  }

  .delete-button {
    padding: 0.35rem 0.8rem;
    border: var(--border-width) solid #b4604f;
    border-radius: var(--radius-md);
    background: none;
    color: #f2b3a5;
    font-size: var(--text-sm);
    cursor: pointer;
    transition: var(--control-transition);
  }

  .delete-button:hover:not(:disabled) {
    border-color: #d97a66;
    background: #2a1210;
  }

  .delete-button:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .delete-note {
    font-size: var(--text-sm);
  }
</style>

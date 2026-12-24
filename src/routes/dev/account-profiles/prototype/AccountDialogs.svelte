<script lang="ts">
  /** The two questions that can lose something: unsaved changes and delete. */
  import Button from "#lib/ui/components/Button.svelte";
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";
  import { labelOf, type Accounts } from "./accounts.svelte.js";

  let { accounts }: { accounts: Accounts } = $props();

  const dialog = $derived(accounts.dialog);
  const target = $derived(dialog ? accounts.find(dialog.id) : undefined);
  const close = () => (accounts.dialog = null);

  function leave(id: string) {
    close();
    accounts.openNow(id);
  }
</script>

<ModalSheet
  open={dialog !== null}
  onclose={close}
  labelledby="account-dialog-title"
  initialFocus="[data-first]"
>
  {#snippet head()}
    <h2 id="account-dialog-title">
      {dialog?.kind === "delete" && target
        ? `Delete ${labelOf(target)}?`
        : `Save changes to ${labelOf(accounts.open)}?`}
    </h2>
  {/snippet}
  {#if dialog?.kind === "delete"}
    {@const { id } = dialog}
    <p>
      Its characters, inventory, planner goals and achievements will be deleted.
      This can’t be undone.
    </p>
    <div class="actions">
      <Button data-first onclick={close}>Keep it</Button>
      <button
        type="button"
        class="danger"
        onclick={() => {
          accounts.remove(id);
          close();
        }}>Delete</button
      >
    </div>
  {:else if dialog}
    {@const { id } = dialog}
    <div class="actions">
      <Button variant="ghost" onclick={close}>Keep editing</Button>
      <Button onclick={() => leave(id)}>Discard</Button>
      <Button variant="primary" data-first onclick={() => leave(id)}
        >Save and switch</Button
      >
    </div>
  {/if}
</ModalSheet>

<style>
  h2 {
    font-family: var(--font-display);
    font-size: 1.1rem;
    font-weight: 600;
  }

  p {
    font-size: var(--text-md);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.6rem;
    margin-top: 0.5rem;
  }

  @media (max-width: 479px) {
    .actions {
      flex-direction: column-reverse;
    }

    .actions > :global(*) {
      justify-content: center;
      min-height: 2.75rem;
    }
  }

  .danger {
    padding: 0.35rem 0.8rem;
    border: var(--border-width) solid #b4604f;
    border-radius: var(--radius-md);
    background: none;
    color: #f2b3a5;
    font-size: var(--text-sm);
    cursor: pointer;
  }

  .danger:hover {
    border-color: #d97a66;
    background: #2a1210;
  }
</style>

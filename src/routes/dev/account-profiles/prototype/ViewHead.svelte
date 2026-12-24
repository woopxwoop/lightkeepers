<script lang="ts">
  /** A view's title and its Back button: atop the menu, or in the sheet's head. */
  import IconChevronDown from "#lib/ui/icons/IconChevronDown.svelte";
  import type { View } from "./accounts.svelte.js";

  let { view = $bindable(), id }: { view: View; id?: string } = $props();

  const titles: Record<View, string> = {
    list: "Game accounts",
    place: "Which server is your current account on?",
    add: "Add account",
    manage: "Manage accounts",
    move: "Change server",
  };
</script>

<div class="head">
  {#if view !== "list"}
    <button
      type="button"
      class="back"
      aria-label="Back"
      onclick={() => (view = view === "move" ? "manage" : "list")}
    >
      <IconChevronDown size={18} />
    </button>
  {/if}
  <h2 {id}>{titles[view]}</h2>
</div>

<style>
  .head {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 2.25rem;
  }

  h2 {
    font-family: var(--font-display);
    font-size: var(--text-base);
    font-weight: 600;
    line-height: 1.3;
  }

  .back {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 2.25rem;
    height: 2.25rem;
    padding: 0;
    border: none;
    border-radius: var(--radius-md);
    background: none;
    color: var(--foreground-color);
    cursor: pointer;
    rotate: 90deg;
  }

  .back:hover {
    background: var(--control-fill);
  }
</style>

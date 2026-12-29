<script lang="ts">
  import { dismiss } from "./escape.ts";
  import Face from "./Face.svelte";
  import { iconOf, matching, type Choice } from "./live.ts";

  let {
    choices,
    chosen,
    busy,
    onpick,
    oncancel,
  }: {
    /** Null until the site has answered. */
    choices: Choice[] | null;
    /** Whether there is a goal for it already. */
    chosen: (choice: Choice) => boolean;
    busy: boolean;
    onpick: (choice: Choice) => void;
    oncancel: () => void;
  } = $props();

  let search = $state("");
  let shown = $derived(matching(choices ?? [], search));
</script>

<div class="picker" role="group" aria-label="Add a goal" {@attach dismiss(oncancel)}>
  <div class="bar">
    <input
      type="search"
      placeholder="Search characters and weapons"
      aria-label="Search characters and weapons"
      bind:value={search}
    />
    <button onclick={oncancel}>Cancel</button>
  </div>
  {#if !choices}
    <p>Loading...</p>
  {:else if !shown.length}
    <p>Nothing matches.</p>
  {/if}
  <div class="grid">
    {#each shown as choice (choice.kind + choice.item)}
      <button
        class={["tile", { unowned: !choice.owned }]}
        title={choice.name}
        disabled={busy}
        onclick={() => onpick(choice)}
      >
        <Face icon={iconOf(choice.icon)} element={null} lazy />
        <span class="title">{choice.name}</span>
        {#if chosen(choice) || !choice.owned}
          <span class="state">{chosen(choice) ? "Has a goal" : "Not owned"}</span>
        {/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .picker {
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .bar {
    display: flex;
    gap: 0.5714rem;
  }
  input {
    flex: 1;
    min-width: 0;
    height: 2.7143rem;
    padding: 0 0.8571rem;
    border-radius: 0.6429rem;
    background: var(--control-fill);
    font-size: 1rem;
    user-select: text;
    outline-offset: -2px;
  }
  input::placeholder {
    color: var(--foreground-quiet);
  }
  button {
    border-radius: 0.8571rem;
    background: var(--control-fill);
    font-size: 1rem;
    font-weight: 600;
  }
  button:hover {
    background: var(--control-fill-hover);
  }
  .bar button {
    height: auto;
    padding: 0 1rem;
  }
  .grid {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) transparent;
    align-content: start;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6.4286rem, 1fr));
    gap: 0.5714rem;
  }
  .tile {
    display: grid;
    align-content: start;
    height: auto;
    padding: 0.4286rem;
    background: none;
    line-height: 1.3;
    text-align: center;
    content-visibility: auto;
    contain-intrinsic-size: auto 9rem;
  }
  .title {
    margin-top: 0.1429rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.9286rem;
  }
  .state {
    font-size: 0.8571rem;
    font-weight: 500;
    color: var(--foreground-quiet);
  }
  .unowned :global(.face) {
    opacity: 0.55;
  }
  p {
    padding: 2rem 0;
    text-align: center;
    color: var(--foreground-quiet);
  }
</style>

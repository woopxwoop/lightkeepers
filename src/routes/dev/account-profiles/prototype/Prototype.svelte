<script lang="ts">
  /** Only the bar is the design. The controls below set up the demo. */
  import { page } from "$app/state";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SegmentedControl from "#lib/ui/components/SegmentedControl.svelte";
  import AccountDialogs from "./AccountDialogs.svelte";
  import { createAccounts, labelOf, type Player } from "./accounts.svelte.js";
  import MockNavBar from "./MockNavBar.svelte";

  const PLAYERS: { value: Player; label: string }[] = [
    { value: "one", label: "One account" },
    { value: "several", label: "Several" },
  ];

  // `?player=one` starts as a player with one account.
  let player = $state<Player>(
    page.url.searchParams.get("player") === "one" ? "one" : "several",
  );

  const accounts = $derived(createAccounts(player));
</script>

<svelte:head>
  <title>Account switcher prototype — Lightkeepers dev</title>
</svelte:head>

<MockNavBar {accounts} />

<!-- `data-prototype` is what to search a production build for. -->
<PageShell>
  <div class="controls" data-prototype="lk-account-profiles-prototype">
    <SegmentedControl
      options={PLAYERS}
      aria-label="Player"
      bind:value={player}
    />
    <label>
      <input type="checkbox" bind:checked={accounts.unsaved} />
      Unsaved changes
    </label>
  </div>
</PageShell>

<p class="sr-only" role="status">
  {accounts.several ? `${labelOf(accounts.open)} is open` : ""}
</p>

<AccountDialogs {accounts} />

<style>
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1.25rem;
  }

  label {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--text-sm);
  }
</style>

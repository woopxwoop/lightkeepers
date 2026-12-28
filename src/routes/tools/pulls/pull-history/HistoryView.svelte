<script lang="ts">
  /** The player's 5-stars and pity per banner, and every state before that. */
  import { pullLanes } from "#lib/pulls/pull-view.js";
  import Button from "#lib/ui/components/Button.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import WishSlot from "#lib/ui/components/WishSlot.svelte";
  import { settingsPath } from "#lib/ui/nav-links.js";
  import ImportPullsModal from "./ImportPullsModal.svelte";
  import type { PullHistoryState } from "./pull-history-state.svelte.js";
  import PullLane from "./PullLane.svelte";
  import RemovePulls from "./RemovePulls.svelte";

  let {
    history,
    signingIn,
  }: { history: PullHistoryState; signingIn: boolean } = $props();

  let lanes = $derived(
    history.current && history.items
      ? pullLanes(history.current, history.items, new Date())
      : [],
  );
  /**
   * What the last import or removal did, shown with the game account it left on
   * screen. Gone when the sign-in changes.
   */
  let done = $derived.by((): { uid: string | null; text: string } | null => {
    void history.account;
    return null;
  });
  let onScreen = $derived(history.current?.uid ?? null);

  async function saved(uid: string, count: number) {
    history.importing = false;
    history.pick(uid);
    const text =
      count > 0
        ? `${count.toLocaleString("en-US")} pulls added.`
        : "No new pulls.";
    done = { uid, text };
    await history.refresh();
  }

  async function removed(name: string) {
    const account = history.account;
    await history.refresh();
    if (account !== history.account) return;
    done = { uid: onScreen, text: `${name} pulls removed.` };
  }
</script>

{#if history.failed && history.items}
  <p class="notice" role="status">
    Could not refresh your pulls.
    <Button onclick={history.refresh}>Try again</Button>
  </p>
{:else if done && done.uid === onScreen}
  <p class="notice" role="status">{done.text}</p>
{/if}

{#if signingIn || (history.account && !history.items && !history.failed)}
  <LoadingState message="Loading your pulls…" />
{:else if !history.account}
  <EmptyState message="Sign in to see your pulls.">
    {#snippet action()}
      <a class="sign-in" href="{settingsPath}#account">Sign in</a>
    {/snippet}
  </EmptyState>
{:else if !history.items}
  <EmptyState message="Could not load your pulls.">
    {#snippet action()}
      <Button onclick={history.refresh}>Try again</Button>
    {/snippet}
  </EmptyState>
{:else if !history.current}
  <section class="empty">
    <div class="blanks" aria-hidden="true">
      {#each { length: 5 }, i (i)}
        <div class="blank"><WishSlot empty /></div>
      {/each}
    </div>
    <p>See how close your next 5★ is.</p>
    <Button
      variant="primary"
      class="first-import"
      onclick={() => (history.importing = true)}>Import a file</Button
    >
  </section>
{:else if lanes.length === 0}
  <!-- Only beginner pulls, and no 5-star among them. -->
  <EmptyState message="No 5★ yet." />
{:else}
  <div class="lanes">
    {#each lanes as lane (`${history.current.uid} ${lane.banner}`)}
      <PullLane {lane} />
    {/each}
  </div>
{/if}

{#if history.account && history.current}
  <!-- Its confirmation never carries over to another game account. -->
  {#key `${history.account} ${history.current.uid}`}
    <RemovePulls
      account={history.account}
      history={history.current}
      onremoved={removed}
      onfailed={history.refresh}
    />
  {/key}
{/if}

{#if history.account}
  <ImportPullsModal
    open={history.importing}
    account={history.account}
    characters={history.characters()}
    uids={history.uids}
    current={onScreen}
    onclose={() => (history.importing = false)}
    onsaved={saved}
    onfailed={history.refresh}
  />
{/if}

<style>
  .notice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin-block: -0.5rem;
    color: var(--foreground-color);
    font-size: var(--text-sm);
  }

  .lanes {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2.25rem 1.5rem;
  }

  @media (min-width: 960px) {
    .lanes {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .lanes > :global(:first-child),
    .lanes > :global(:last-child:nth-child(even)) {
      grid-column: 1 / -1;
    }
  }

  .empty {
    padding-block: var(--space-4);
    text-align: center;
  }

  .blanks {
    display: flex;
    justify-content: center;
    gap: 0.75rem;
  }

  .blank {
    flex: 0 1 5.25rem;
    pointer-events: none;
  }

  .empty p {
    margin: 1.75rem 0 1.1rem;
    font-size: var(--text-lg);
    font-weight: 500;
  }

  .empty :global(.first-import) {
    min-height: 2.75rem;
    padding-inline: 1.1rem;
    font-size: var(--text-md);
  }

  .sign-in {
    display: inline-flex;
    align-items: center;
    min-height: 2.75rem;
    padding-inline: 1.1rem;
    border-radius: var(--radius-md);
    background: var(--accent-1);
    color: var(--control-knob-on);
    font-size: var(--text-md);
    font-weight: 600;
    text-decoration: none;
  }

  .sign-in:hover {
    background: color-mix(in srgb, var(--accent-1) 88%, white);
  }

  @media (max-width: 640px) {
    .blank:nth-child(n + 4) {
      display: none;
    }
  }
</style>

<script lang="ts">
  /**
   * The whole feature: switch, add, move and delete game accounts. The
   * desktop menu and the phone sheet both show it.
   */
  import { tick } from "svelte";
  import ActionMenu from "#lib/ui/components/ActionMenu.svelte";
  import AccountAvatar from "./AccountAvatar.svelte";
  import {
    labelOf,
    SERVERS,
    shortOf,
    type Accounts,
    type Server,
    type View,
  } from "./accounts.svelte.js";

  let {
    accounts,
    view = $bindable("list"),
    onclose,
  }: { accounts: Accounts; view?: View; onclose: () => void } = $props();

  let rootEl: HTMLDivElement | null = $state(null);
  let movingId = $state("main");
  /** The first account's server, saved only once another account is added. */
  let placed = $state<Server | null>(null);

  const choices = $derived(
    view === "place"
      ? SERVERS
      : accounts.free.filter((server) => server.id !== placed),
  );

  // A new view replaces the button that was focused, also when it opens first.
  let shown: View = "list";
  $effect(() => {
    if (view === shown) return;
    shown = view;
    if (view === "list") placed = null;
    void tick().then(() => rootEl?.querySelector("button")?.focus());
  });

  const actions = (id: string) => [
    ...(id === accounts.defaultId
      ? []
      : [
          {
            id: "default",
            label: "Make default",
            onclick: () => (accounts.defaultId = id),
          },
        ]),
    ...(accounts.free.length === 0
      ? []
      : [
          {
            id: "server",
            label: "Change server",
            onclick: () => {
              movingId = id;
              view = "move";
            },
          },
        ]),
    // The default can't be deleted: another has to take its place first.
    ...(id === accounts.defaultId
      ? []
      : [
          {
            id: "delete",
            label: "Delete",
            onclick: () => {
              onclose();
              accounts.dialog = { kind: "delete", id };
            },
          },
        ]),
  ];

  /** Escape closes an open options menu only, not the whole switcher with it. */
  function closeOptions(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    const options = rootEl?.querySelector<HTMLElement>(
      '[aria-haspopup="menu"][aria-expanded="true"]',
    );
    if (!options) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    options.click();
    options.focus();
  }

  function pick(server: Server) {
    if (view === "place") {
      placed = server;
      view = "add";
    } else if (view === "move") {
      accounts.setServer(movingId, server);
      view = "manage";
    } else {
      onclose();
      accounts.add(server, placed);
    }
  }
</script>

<svelte:window onkeydowncapture={closeOptions} />

<div class="switcher" bind:this={rootEl}>
  {#if view === "list"}
    {#each accounts.list as account (account.id)}
      {@const current = account.id === accounts.open.id}
      <button
        type="button"
        class="row"
        aria-current={current ? "true" : undefined}
        onclick={() => {
          onclose();
          accounts.switchTo(account.id);
        }}
      >
        <AccountAvatar
          portrait={account.portrait}
          letters={shortOf(account)}
          size="2.5rem"
          ring={current}
        />
        <span class="text">
          <span class="name">{labelOf(account)}</span>
          <span class="sub"
            >{account.characters
              ? `${account.characters} characters`
              : "No characters yet"}</span
          >
        </span>
        {#if current}
          <svg class="tick" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="11" />
            <path d="m7 12.5 3.3 3.3L17 9" />
          </svg>
        {/if}
      </button>
    {/each}
    {#if accounts.free.length > 0}
      <button
        type="button"
        class="row"
        onclick={() => (view = accounts.addView())}
      >
        <span class="plus" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
        </span>
        <span class="name">Add account</span>
      </button>
    {/if}
    <button type="button" class="link" onclick={() => (view = "manage")}
      >Manage accounts</button
    >
  {:else if view === "manage"}
    {#each accounts.list as account (account.id)}
      {@const name = labelOf(account)}
      {@const items = actions(account.id)}
      <div class="row">
        <AccountAvatar
          portrait={account.portrait}
          letters={shortOf(account)}
          size="2.5rem"
        />
        <span class="text">
          <span class="name">{name}</span>
          {#if account.id === accounts.defaultId}
            <span class="sub">Default</span>
          {/if}
        </span>
        {#if items.length > 0}
          <ActionMenu label="Options for {name}" {items} />
        {/if}
      </div>
    {/each}
  {:else}
    {#each choices as server (server.id)}
      <button type="button" class="row" onclick={() => pick(server.id)}>
        <AccountAvatar letters={server.short} size="2.5rem" />
        <span class="name">{server.label}</span>
      </button>
    {/each}
  {/if}
</div>

<style>
  .switcher {
    display: flex;
    flex-direction: column;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 0.85rem;
    width: 100%;
    min-height: 3.5rem;
    padding: 0.45rem 0.7rem;
    border: none;
    border-radius: var(--radius-md);
    background: none;
    color: var(--foreground-color);
    font-family: var(--font-display);
    text-align: left;
  }

  button.row,
  .link {
    cursor: pointer;
  }

  button.row:hover,
  .link:hover {
    background: var(--control-fill);
  }

  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .name {
    font-size: var(--text-base);
    font-weight: 600;
  }

  .sub {
    color: var(--foreground-mid);
    font-family: var(--font-body);
    font-size: var(--text-xs);
  }

  .tick {
    flex-shrink: 0;
    width: 1.35rem;
    height: 1.35rem;
    fill: none;
    stroke: var(--background-color);
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .tick circle {
    fill: var(--foreground-color);
    stroke: none;
  }

  .plus {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: var(--radius-pill);
    background: var(--control-fill);
  }

  .plus svg {
    width: 1.2rem;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }

  .link {
    min-height: 2.5rem;
    padding: 0.35rem 0.7rem;
    border: none;
    border-radius: var(--radius-md);
    background: none;
    color: var(--foreground-mid);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 500;
    text-align: left;
  }
</style>

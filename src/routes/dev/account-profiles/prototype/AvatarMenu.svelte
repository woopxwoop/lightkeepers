<script lang="ts">
  /** Desktop: the avatar button and its menu, with the accounts on top. */
  import ProfileAvatar from "#lib/ui/components/ProfileAvatar.svelte";
  import IconChevronDown from "#lib/ui/icons/IconChevronDown.svelte";
  import { settingsLinks } from "#lib/ui/nav-links.js";
  import AccountAvatar from "./AccountAvatar.svelte";
  import {
    labelOf,
    shortOf,
    type Accounts,
    type View,
  } from "./accounts.svelte.js";
  import Switcher from "./Switcher.svelte";
  import ViewHead from "./ViewHead.svelte";

  let { accounts }: { accounts: Accounts } = $props();

  const panelId = $props.id();
  let open = $state(false);
  let view = $state<View>("list");
  let rootEl: HTMLDivElement | null = $state(null);
  let triggerEl: HTMLButtonElement | null = $state(null);

  function close() {
    open = false;
    view = "list";
  }

  /** The focused row goes away with the menu. */
  function finish() {
    close();
    triggerEl?.focus();
  }

  /** The options menu is moved to `<body>`, but still belongs to this one. */
  const inside = (node: Node) =>
    !!rootEl?.contains(node) ||
    !!(
      node instanceof Element && node.closest('[role="menu"], [role="dialog"]')
    );

  function closeFromOutside(event: PointerEvent) {
    if (open && !inside(event.target as Node)) close();
  }

  function closeWhenFocusLeaves(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (next && !inside(next)) close();
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (!open || event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    finish();
  }
</script>

<svelte:window onpointerdown={closeFromOutside} onkeydown={closeOnEscape} />

<div class="menu" bind:this={rootEl} onfocusout={closeWhenFocusLeaves}>
  <button
    type="button"
    class="trigger"
    aria-label={accounts.several
      ? `Switch account, ${labelOf(accounts.open)}`
      : "Profile and settings"}
    aria-expanded={open}
    aria-controls={open ? panelId : undefined}
    bind:this={triggerEl}
    onclick={() => (open ? close() : (open = true))}
  >
    {#if accounts.several}
      <AccountAvatar
        portrait={accounts.open.portrait}
        letters={shortOf(accounts.open)}
        size="1.75rem"
      />
      {#if accounts.open.portrait}<span>{shortOf(accounts.open)}</span>{/if}
    {:else}
      <ProfileAvatar size="1.75rem" />
    {/if}
    <IconChevronDown size={12} strokeWidth={2.5} />
  </button>
  {#if open}
    <div id={panelId} class="panel">
      {#if view !== "list"}<ViewHead bind:view />{/if}
      <!-- One switcher for every view, so it can move the focus between them. -->
      {#if view !== "list" || accounts.several}
        <Switcher {accounts} bind:view onclose={finish} />
      {:else}
        <p class="user">Lumine</p>
      {/if}
      {#if view === "list"}
        <nav class="group" aria-label="Settings">
          {#each settingsLinks as link (link.id)}
            <a class="item" href={link.path}>{link.label}</a>
          {/each}
          {#if !accounts.several}
            <button
              type="button"
              class="item"
              onclick={() => (view = accounts.addView())}
              >Add game account</button
            >
          {/if}
        </nav>
        <div class="group">
          <button type="button" class="item" onclick={close}>Sign out</button>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .menu {
    position: relative;
  }

  .trigger {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    height: 2.25rem;
    padding: 0 0.55rem 0 0.2rem;
    border: var(--border-width) solid rgba(255, 255, 255, 0.22);
    border-radius: var(--radius-pill);
    background: none;
    color: var(--foreground-mid);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
    transition: var(--control-transition);
  }

  .trigger:hover,
  .trigger[aria-expanded="true"] {
    color: var(--foreground-color);
    border-color: rgba(255, 255, 255, 0.4);
    background: var(--control-fill);
  }

  .panel {
    position: absolute;
    top: calc(100% + 0.5rem);
    right: 0;
    width: 19rem;
    max-height: calc(100dvh - var(--nav-height) - 1rem);
    overflow-y: auto;
    padding: 0.4rem;
    border: var(--border-width) solid rgba(255, 255, 255, 0.14);
    border-radius: var(--radius-lg);
    background: var(--background-mid);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
  }

  .user {
    padding: 0.5rem 0.7rem 0.6rem;
    font-family: var(--font-display);
    font-weight: 600;
  }

  .group {
    padding: 0.4rem 0;
    border-top: var(--border-width) solid rgba(255, 255, 255, 0.1);
  }

  .group:last-child {
    padding-bottom: 0;
  }

  .item {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 2.25rem;
    padding: 0.35rem 0.7rem;
    border: none;
    border-radius: var(--radius-md);
    background: none;
    color: var(--foreground-mid);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 500;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
  }

  .item:hover {
    color: var(--foreground-color);
    background: var(--control-fill);
  }
</style>

<script lang="ts">
  /**
   * Avatar button and its menu: sign-in, settings, background toggle and site
   * links. A disclosure, not an ARIA menu: it holds ordinary links and buttons.
   */
  import { dev } from "$app/env";
  import { page } from "$app/state";
  import { untrack } from "svelte";
  import { authClient } from "#lib/auth-client.js";
  import { researchChatOpen } from "#lib/research/research-chat-open.js";
  import { DISCORD_INVITE_URL } from "#lib/site.js";
  import {
    backgroundVisible,
    toggleBackgroundVisible,
  } from "#lib/stores/preferences.js";
  import ProfileAvatar from "#lib/ui/components/ProfileAvatar.svelte";
  import Toggle from "#lib/ui/components/Toggle.svelte";
  import IconChevronDown from "#lib/ui/icons/IconChevronDown.svelte";
  import {
    accountSettingsPath,
    patchNotesPath,
    settingsLinks,
  } from "#lib/ui/nav-links.js";

  const session = authClient.useSession();
  const panelId = $props.id();

  let open = $state(false);
  let rootEl: HTMLDivElement | null = $state(null);
  let triggerEl: HTMLButtonElement | null = $state(null);

  const user = $derived($session.data?.user);

  // Close on navigation, including Settings ?tab= changes.
  $effect(() => {
    void page.url.href;
    untrack(() => (open = false));
  });

  function closeFromOutside(event: PointerEvent) {
    if (open && !rootEl?.contains(event.target as Node)) open = false;
  }

  function closeWhenFocusLeaves(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (next && !rootEl?.contains(next)) open = false;
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (!open || event.key !== "Escape") return;
    event.preventDefault();
    open = false;
    triggerEl?.focus();
  }

  function signOut() {
    open = false;
    void authClient.signOut();
  }

  function openResearch() {
    open = false;
    researchChatOpen.set(true);
  }
</script>

<svelte:window onpointerdown={closeFromOutside} onkeydown={closeOnEscape} />

<div class="profile" bind:this={rootEl} onfocusout={closeWhenFocusLeaves}>
  <button
    type="button"
    class="profile-trigger"
    aria-label="Profile and settings"
    aria-expanded={open}
    aria-controls={open ? panelId : undefined}
    bind:this={triggerEl}
    onclick={() => (open = !open)}
  >
    <ProfileAvatar size="1.75rem" />
    <IconChevronDown size={12} strokeWidth={2.5} />
  </button>

  {#if open}
    <div id={panelId} class="profile-panel">
      {#if user}
        <div class="profile-user">
          <ProfileAvatar size="2.1rem" />
          <span class="profile-name">{user.name}</span>
        </div>
      {:else if !$session.isPending}
        <a class="profile-item profile-sign-in" href={accountSettingsPath}
          >Sign in</a
        >
      {/if}

      <nav class="profile-group" aria-label="Settings">
        <p class="eyebrow profile-label">Settings</p>
        {#each settingsLinks as link (link.tab)}
          <a class="profile-item" href={link.path}>{link.label}</a>
        {/each}
      </nav>

      <div class="profile-group">
        <div class="profile-item profile-switch">
          <span>Lighthouse background</span>
          <Toggle
            bind:pressed={
              () => $backgroundVisible,
              () => toggleBackgroundVisible(page.url.pathname)
            }
            aria-label="Lighthouse background"
          />
        </div>
        <a class="profile-item" href={patchNotesPath}>Patch notes</a>
        <a
          class="profile-item"
          href={DISCORD_INVITE_URL}
          target="_blank"
          rel="noopener noreferrer">Discord</a
        >
        {#if dev}
          <button type="button" class="profile-item" onclick={openResearch}
            >Research (dev)</button
          >
        {/if}
      </div>

      {#if user}
        <div class="profile-group">
          <button type="button" class="profile-item" onclick={signOut}
            >Sign out</button
          >
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .profile {
    position: relative;
  }

  .profile-trigger {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    height: 2.25rem;
    padding: 0 0.55rem 0 0.2rem;
    border: var(--border-width) solid rgba(255, 255, 255, 0.22);
    border-radius: var(--radius-pill);
    background: none;
    color: var(--foreground-mid);
    cursor: pointer;
    transition: var(--control-transition);
  }

  .profile-trigger:hover,
  .profile-trigger[aria-expanded="true"] {
    color: var(--foreground-color);
    border-color: rgba(255, 255, 255, 0.4);
    background: var(--control-fill);
  }

  .profile-panel {
    position: absolute;
    top: calc(100% + 0.5rem);
    right: 0;
    width: 16rem;
    max-height: calc(100dvh - var(--nav-height) - 1rem);
    overflow-y: auto;
    padding: 0.4rem;
    border: var(--border-width) solid rgba(255, 255, 255, 0.14);
    border-radius: var(--radius-lg);
    background: var(--background-mid);
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
  }

  .profile-user {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.6rem 0.7rem;
  }

  .profile-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-display);
    font-weight: 600;
  }

  .profile-group {
    padding: 0.4rem 0;
    border-top: var(--border-width) solid rgba(255, 255, 255, 0.1);
  }

  .profile-group:last-child {
    padding-bottom: 0;
  }

  .profile-label {
    margin: 0.2rem 0.7rem 0.3rem;
  }

  .profile-item {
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
  }

  button.profile-item {
    cursor: pointer;
  }

  .profile-item:not(.profile-switch):hover {
    color: var(--foreground-color);
    background: var(--control-fill);
  }

  .profile-sign-in {
    margin-bottom: 0.3rem;
    color: var(--foreground-color);
    font-weight: 600;
  }

  .profile-switch {
    justify-content: space-between;
    gap: 0.75rem;
  }
</style>

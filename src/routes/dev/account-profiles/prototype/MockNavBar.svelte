<script lang="ts">
  /** Copy of the site's bar with the account switcher; hides the real one. */
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";
  import NavSectionLinks from "#lib/ui/components/NavSectionLinks.svelte";
  import IconCalendarWeek from "#lib/ui/icons/IconCalendarWeek.svelte";
  import { homePath } from "#lib/ui/nav-links.js";
  import AccountAvatar from "./AccountAvatar.svelte";
  import {
    labelOf,
    shortOf,
    type Accounts,
    type View,
  } from "./accounts.svelte.js";
  import AvatarMenu from "./AvatarMenu.svelte";
  import MockDrawer from "./MockDrawer.svelte";
  import Switcher from "./Switcher.svelte";
  import ViewHead from "./ViewHead.svelte";

  let { accounts }: { accounts: Accounts } = $props();

  let expanded = $state(false);
  let drawerOpen = $state(false);
  let sheetOpen = $state(false);
  let view = $state<View>("list");

  function openSheet(next: View) {
    view = next;
    sheetOpen = true;
  }
</script>

<header class="bar mock-nav-bar" class:expanded>
  <a href={homePath} class="brand">
    <img src="/lightkeepers-mark.png" alt="" width="32" height="32" />
    Lightkeepers
  </a>

  <NavSectionLinks bind:expanded />

  <div class="end wide">
    <button type="button" class="farm">
      <IconCalendarWeek size={16} />
      Farm today
    </button>
    <AvatarMenu {accounts} />
  </div>

  <div class="end phone">
    {#if accounts.several}
      <button
        type="button"
        class="tap"
        aria-label="Switch account, {labelOf(accounts.open)}"
        aria-haspopup="dialog"
        aria-expanded={sheetOpen}
        onclick={() => openSheet("list")}
      >
        <AccountAvatar
          portrait={accounts.open.portrait}
          letters={shortOf(accounts.open)}
          size="2rem"
        />
        {#if accounts.open.portrait}{shortOf(accounts.open)}{/if}
      </button>
    {/if}
    <button
      type="button"
      class="tap"
      aria-label="Open menu"
      aria-haspopup="dialog"
      aria-expanded={drawerOpen}
      onclick={() => (drawerOpen = true)}
    >
      <span class="lines"><i></i><i></i><i></i></span>
    </button>
  </div>
</header>

<MockDrawer
  bind:open={drawerOpen}
  onadd={accounts.several ? undefined : () => openSheet(accounts.addView())}
/>

<ModalSheet
  open={sheetOpen}
  onclose={() => (sheetOpen = false)}
  labelledby="switch-title"
  size="bottom"
  initialFocus="[aria-current], .back"
>
  {#snippet head()}
    <ViewHead bind:view id="switch-title" />
  {/snippet}
  <Switcher {accounts} bind:view onclose={() => (sheetOpen = false)} />
</ModalSheet>

<style>
  /* The site's own bar would stay in the Tab order underneath. Only while this
     one is on the page: the dev server keeps these styles after leaving it. */
  :global(body:has(.mock-nav-bar) header.nav-bar) {
    visibility: hidden;
  }

  .bar {
    --nav-sub-height: 3.25rem;
    position: fixed;
    inset: 0 0 auto;
    /* Over the real bar (100), under dialogs (120). */
    z-index: 101;
    display: grid;
    grid-template: var(--nav-height) / auto auto minmax(0, 1fr);
    align-items: center;
    column-gap: 1.75rem;
    height: var(--nav-height);
    padding: 0 var(--page-gutter);
    border-bottom: var(--border-width) solid rgba(255, 255, 255, 0.1);
    background: var(--background-color);
    transition: height 0.2s ease;
  }

  .bar.expanded {
    height: calc(var(--nav-height) + var(--nav-sub-height));
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    color: var(--foreground-color);
    font-family: var(--font-brand);
    font-size: 1.2rem;
    font-weight: 600;
    letter-spacing: var(--tracking-brand);
    text-decoration: none;
  }

  .brand img {
    width: 2rem;
    height: 2rem;
    object-fit: contain;
    filter: invert(1);
  }

  .end {
    grid-column: 3;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.5rem;
  }

  .phone {
    gap: 0.15rem;
    margin-right: -0.5rem;
  }

  .farm {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    height: 2.25rem;
    padding: 0 0.75rem;
    border: none;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-mid);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 500;
  }

  .tap {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-width: 2.75rem;
    height: 2.75rem;
    padding: 0 0.4rem;
    border: none;
    border-radius: var(--radius-md);
    background: none;
    color: var(--foreground-mid);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
  }

  .tap:hover {
    background: var(--control-fill);
  }

  .lines {
    display: grid;
    gap: 5px;
  }

  .lines i {
    width: 24px;
    height: 2px;
    border-radius: 2px;
    background: var(--foreground-color);
  }

  @media (max-width: 1023px) {
    .wide {
      display: none;
    }
  }

  @media (min-width: 1024px) {
    .phone {
      display: none;
    }
  }
</style>

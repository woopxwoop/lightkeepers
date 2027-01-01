<script lang="ts">
  /** Phone nav: the sections, the farming and codes sheets, and site links. */
  import { page } from "$app/state";
  import { authClient } from "#lib/auth-client.js";
  import { newCodes } from "#lib/app/new-codes.js";
  import { codesOpen } from "#lib/codes/codes-open.js";
  import { newCodesLabel } from "#lib/codes/codes-seen.js";
  import { plannerItineraryOpen } from "#lib/planner/planner-itinerary-open.js";
  import { DISCORD_INVITE_URL } from "#lib/site.js";
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";
  import NewCodesMark from "#lib/ui/components/NewCodesMark.svelte";
  import ProfileAvatar from "#lib/ui/components/ProfileAvatar.svelte";
  import IconCalendarWeek from "#lib/ui/icons/IconCalendarWeek.svelte";
  import IconGift from "#lib/ui/icons/IconGift.svelte";
  import {
    isPathActive,
    isSectionActive,
    navSections,
    patchNotesPath,
    settingsPath,
  } from "#lib/ui/nav-links.js";

  let { open = $bindable(false) }: { open: boolean } = $props();

  const session = authClient.useSession();
  const user = $derived($session.data?.user);

  function close() {
    open = false;
  }

  function openFarming() {
    close();
    plannerItineraryOpen.set(true);
  }

  function openCodes() {
    close();
    codesOpen.set(true);
  }

  const current = (path: string) =>
    isPathActive(page.url.pathname, path) ? "page" : undefined;
</script>

<ModalSheet
  {open}
  onclose={close}
  label="Navigation menu"
  closeOnNavigate
  size="side"
>
  {#snippet head()}
    <span class="eyebrow">Menu</span>
  {/snippet}

  <!-- Same-page links don't navigate, so each link also closes the drawer. -->
  <a class="drawer-profile drawer-enter" href={settingsPath} onclick={close}>
    <ProfileAvatar size="2.25rem" />
    <span class="drawer-text">
      <span class="drawer-name">{user?.name ?? "Sign in"}</span>
      <span class="drawer-hint">Sign-in & sync</span>
    </span>
  </a>

  <nav class="drawer-nav" aria-label="Primary">
    {#each navSections as section, i (section.id)}
      <a
        class="drawer-section drawer-enter"
        style:--i={i + 1}
        href={section.links[0].path}
        data-sveltekit-preload-data={section.links[0].preload}
        aria-current={isSectionActive(page.url.pathname, section)
          ? "true"
          : undefined}
        onclick={close}
      >
        <span class="drawer-title">{section.label}</span>
        <span class="drawer-hint">{section.hint}</span>
      </a>
    {/each}
  </nav>

  <button
    type="button"
    class="drawer-farm drawer-enter"
    style:--i={navSections.length + 1}
    onclick={openFarming}
  >
    <IconCalendarWeek size={16} />
    Farm today
  </button>
  <button
    type="button"
    class="drawer-farm drawer-enter"
    style:--i={navSections.length + 2}
    aria-label={newCodesLabel("Codes", $newCodes)}
    onclick={openCodes}
  >
    <span class="drawer-gift"><IconGift size={16} /><NewCodesMark /></span>
    Codes
  </button>

  <div class="drawer-foot">
    <a href={settingsPath} aria-current={current(settingsPath)} onclick={close}
      >Settings</a
    >
    <a
      href={patchNotesPath}
      aria-current={current(patchNotesPath)}
      onclick={close}>Patch notes</a
    >
    <a href={DISCORD_INVITE_URL} target="_blank" rel="noopener noreferrer"
      >Discord</a
    >
  </div>
</ModalSheet>

<style>
  a,
  .drawer-farm {
    color: var(--foreground-mid);
    font-family: var(--font-display);
    font-weight: 500;
    text-decoration: none;
    border-radius: var(--radius-md);
  }

  a:hover,
  .drawer-farm:hover {
    color: var(--foreground-color);
    background: var(--control-fill-hover);
  }

  /* Items settle in one after another while the panel slides. */
  .drawer-enter {
    animation: drawer-item-in 360ms cubic-bezier(0.22, 1, 0.36, 1) both;
    animation-delay: calc(80ms + 45ms * var(--i, 0));
  }

  @keyframes drawer-item-in {
    from {
      opacity: 0;
      transform: translateX(0.75rem);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .drawer-enter {
      animation: none;
    }
  }

  .drawer-profile {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.65rem 0.75rem;
    background: var(--control-fill);
  }

  .drawer-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .drawer-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--foreground-color);
    font-weight: 600;
  }

  .drawer-nav {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding-bottom: 0.75rem;
    border-bottom: var(--border-width) solid rgba(255, 255, 255, 0.1);
  }

  .drawer-section {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: 0.75rem 0.85rem;
  }

  .drawer-section[aria-current] {
    background: var(--control-fill-hover);
  }

  .drawer-title {
    font-size: 1.1rem;
    font-weight: 600;
    color: var(--foreground-color);
  }

  .drawer-hint {
    font-family: var(--font-body);
    font-size: var(--text-sm);
    font-weight: 400;
  }

  .drawer-farm {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    min-height: 2.75rem;
    padding: 0 0.85rem;
    border: none;
    background: var(--control-fill);
    font-size: var(--text-base);
    cursor: pointer;
  }

  .drawer-gift {
    position: relative;
  }

  .drawer-foot {
    display: flex;
    margin-top: auto;
    padding-top: 0.5rem;
    border-top: var(--border-width) solid rgba(255, 255, 255, 0.1);
  }

  .drawer-foot a {
    flex: 1 1 auto;
    display: grid;
    place-items: center;
    min-height: 2.75rem;
    padding: 0 0.4rem;
    font-size: var(--text-sm);
    white-space: nowrap;
  }

  .drawer-foot a[aria-current] {
    color: var(--foreground-color);
  }
</style>

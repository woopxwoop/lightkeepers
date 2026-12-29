<script lang="ts">
  /**
   * Desktop section links. Hovering or tabbing to one opens a second row with
   * its pages; `expanded` lets the bar grow to fit. Touch skips the row: a tap
   * goes to the section, whose page has the same links as tabs. The current
   * section opens no row while those tabs are in the bar.
   */
  import { page } from "$app/state";
  import { onDestroy } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { fade } from "svelte/transition";
  import {
    isPathActive,
    isSectionActive,
    navSections,
    type NavSection,
  } from "#lib/ui/nav-links.js";

  let { expanded = $bindable(false) }: { expanded?: boolean } = $props();

  /** Grace period so a slightly wobbly pointer doesn't close the row. */
  const CLOSE_DELAY_MS = 120;

  let openId = $state<NavSection["id"] | null>(null);
  /** Matches where `SectionTabs` moves into the bar. */
  const tabsInBar = new MediaQuery("min-width: 1280px", false);
  let closeTimer: ReturnType<typeof setTimeout> | undefined;

  onDestroy(() => clearTimeout(closeTimer));

  const opensRow = (section: NavSection) =>
    !(tabsInBar.current && isSectionActive(page.url.pathname, section));

  function show(section: NavSection | null) {
    clearTimeout(closeTimer);
    openId = section && opensRow(section) ? section.id : null;
    expanded = openId !== null;
  }

  // Following a link in the row, or widening the window, can move this
  // section's tabs into the bar while its row is open.
  $effect(() => {
    const open = navSections.find((section) => section.id === openId);
    if (open && !opensRow(open)) show(null);
  });

  function closeSoon() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => show(null), CLOSE_DELAY_MS);
  }

  function showOnHover(event: PointerEvent, section: NavSection) {
    if (event.pointerType !== "touch") show(section);
  }

  function showOnKeyboardFocus(event: FocusEvent, section: NavSection) {
    if ((event.target as Element).matches(":focus-visible")) show(section);
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === "Escape" && openId) show(null);
  }
</script>

<svelte:window onkeydown={closeOnEscape} />

<nav class="nav-links" aria-label="Primary">
  {#each navSections as section (section.id)}
    {@const open = openId === section.id}
    <div
      class="nav-section"
      role="presentation"
      onpointerenter={(event) => showOnHover(event, section)}
      onpointerleave={closeSoon}
      onfocusin={(event) => showOnKeyboardFocus(event, section)}
      onfocusout={closeSoon}
    >
      <a
        href={section.links[0].path}
        class="nav-link"
        class:open
        data-sveltekit-preload-data={section.links[0].preload}
        aria-expanded={opensRow(section) ? open : undefined}
        aria-current={isSectionActive(page.url.pathname, section)
          ? "true"
          : undefined}>{section.label}</a
      >
      {#if open}
        <div class="nav-sub-row" in:fade={{ duration: 160 }}>
          {#each section.links as link (link.path)}
            <a
              href={link.path}
              class="nav-sub-link"
              data-sveltekit-preload-data={link.preload}
              aria-current={isPathActive(page.url.pathname, link.path)
                ? "page"
                : undefined}>{link.label}</a
            >
          {/each}
        </div>
      {/if}
    </div>
  {/each}
</nav>

<style>
  .nav-links {
    display: none;
    gap: 0.15rem;
    height: 100%;
  }

  /* Full bar height, so there is no dead gap between a link and its row. */
  .nav-section {
    position: relative;
    display: flex;
    align-items: center;
    height: 100%;
  }

  .nav-link {
    display: grid;
    place-items: center;
    min-height: var(--control-height);
    padding: 0 0.9rem;
    border-radius: var(--radius-md);
    font-family: var(--font-display);
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--foreground-mid);
    text-decoration: none;
    transition: var(--control-transition);
  }

  .nav-link:hover,
  .nav-link.open,
  .nav-link[aria-current] {
    color: var(--foreground-color);
  }

  .nav-link:hover,
  .nav-link.open {
    background: var(--control-fill);
  }

  .nav-link[aria-current] {
    background: var(--control-fill-hover);
  }

  .nav-sub-row {
    position: absolute;
    top: 100%;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    height: var(--nav-sub-height);
    white-space: nowrap;
  }

  .nav-sub-link {
    display: flex;
    align-items: flex-start;
    padding: 0.2rem 0.75rem 0;
    font-family: var(--font-display);
    font-size: 0.95rem;
    font-weight: 500;
    color: var(--foreground-mid);
    text-decoration: none;
    transition: var(--control-transition);
  }

  .nav-sub-link:hover,
  .nav-sub-link[aria-current] {
    color: var(--foreground-color);
  }

  .nav-sub-link:hover {
    text-decoration: underline;
    text-underline-offset: 0.3em;
  }

  @media (min-width: 1024px) {
    .nav-links {
      display: flex;
    }
  }
</style>

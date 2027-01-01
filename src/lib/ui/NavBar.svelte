<script lang="ts">
  /**
   * Fixed top bar: section links, the current section's tabs (from 1280px) and
   * the profile menu; a drawer under 1024px.
   */
  import { page } from "$app/state";
  import { newCodes } from "#lib/app/new-codes.js";
  import { codesOpen } from "#lib/codes/codes-open.js";
  import { newCodesLabel } from "#lib/codes/codes-seen.js";
  import { plannerItineraryOpen } from "#lib/planner/planner-itinerary-open.js";
  import {
    backgroundVisible,
    toggleBackgroundVisible,
  } from "#lib/stores/preferences.js";
  import NavMobileDrawer from "#lib/ui/components/NavMobileDrawer.svelte";
  import NavProfileMenu from "#lib/ui/components/NavProfileMenu.svelte";
  import NavSectionLinks from "#lib/ui/components/NavSectionLinks.svelte";
  import NewCodesMark from "#lib/ui/components/NewCodesMark.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import IconCalendarWeek from "#lib/ui/icons/IconCalendarWeek.svelte";
  import IconGift from "#lib/ui/icons/IconGift.svelte";
  import { homePath, isSectionActive, navSections } from "#lib/ui/nav-links.js";

  let scrolled = $state(false);
  let drawerOpen = $state(false);
  /** A section's second row is showing. */
  let expanded = $state(false);
  const section = $derived(
    navSections.find((entry) => isSectionActive(page.url.pathname, entry)),
  );

  $effect(() => {
    const onScroll = () => {
      scrolled = window.scrollY > 30;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  });
</script>

<header class="nav-bar" class:scrolled class:expanded>
  <div class="nav-brand">
    <button
      type="button"
      class="nav-mark-btn"
      aria-pressed={$backgroundVisible}
      aria-label="Lighthouse background"
      onclick={() => toggleBackgroundVisible(page.url.pathname)}
    >
      <img
        class="nav-mark"
        src="/lightkeepers-mark.png"
        alt=""
        width="32"
        height="32"
        decoding="async"
      />
    </button>
    <a
      href={homePath}
      class="nav-wordmark"
      aria-current={page.url.pathname === homePath ? "page" : undefined}
      >Lightkeepers</a
    >
  </div>

  <NavSectionLinks bind:expanded />

  {#if section}<SectionTabs section={section.id} inBar />{/if}

  <div class="nav-end">
    <button
      type="button"
      class="control nav-farm"
      aria-haspopup="dialog"
      aria-expanded={$codesOpen}
      aria-label={newCodesLabel("Codes", $newCodes)}
      onclick={() => codesOpen.set(true)}
    >
      <span class="nav-gift"><IconGift size={16} /><NewCodesMark /></span>
      Codes
    </button>
    <button
      type="button"
      class="control nav-farm"
      aria-haspopup="dialog"
      aria-expanded={$plannerItineraryOpen}
      onclick={() => plannerItineraryOpen.set(true)}
    >
      <IconCalendarWeek size={16} />
      Farm today
    </button>
    <NavProfileMenu />
  </div>

  <button
    type="button"
    class="hamburger"
    aria-label={newCodesLabel("Open menu", $newCodes)}
    aria-haspopup="dialog"
    aria-expanded={drawerOpen}
    onclick={() => (drawerOpen = true)}
  >
    <span class="bars">
      <span class="bar"></span>
      <span class="bar"></span>
      <span class="bar"></span>
      <NewCodesMark />
    </span>
  </button>
</header>

<NavMobileDrawer bind:open={drawerOpen} />

<style>
  .nav-bar {
    position: fixed;
    top: 0;
    /* Tall enough to cover the page tabs underneath. */
    --nav-sub-height: 3.25rem;
    z-index: 100;
    display: grid;
    grid-template: var(--nav-height) / auto auto 1fr;
    align-items: center;
    column-gap: 1.25rem;
    width: 100%;
    height: var(--nav-height);
    padding: 0 var(--page-gutter);
    border-bottom: var(--border-width) solid transparent;
    background: color-mix(in srgb, black 10%, transparent);
    transition:
      background-color 0.25s ease,
      height 0.2s ease,
      border-color 0.25s ease;
  }

  .nav-bar.scrolled {
    background: color-mix(in srgb, var(--background-color) 94%, transparent);
    border-bottom-color: rgba(255, 255, 255, 0.1);
  }

  /* Solid: the second row sits over page content. */
  .nav-bar.expanded {
    height: calc(var(--nav-height) + var(--nav-sub-height));
    background: var(--background-color);
    border-bottom-color: rgba(255, 255, 255, 0.1);
  }

  .nav-brand {
    display: flex;
    align-items: center;
    gap: 0.625rem;
  }

  /* The lighthouse switches the background; it dims while that is off. */
  .nav-mark-btn {
    display: grid;
    place-items: center;
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
  }

  .nav-mark-btn[aria-pressed="false"] .nav-mark {
    opacity: 0.55;
  }

  .nav-mark-btn:hover .nav-mark {
    opacity: 0.8;
  }

  .nav-wordmark {
    font-family: var(--font-brand);
    font-size: 1.2rem;
    font-weight: 600;
    letter-spacing: var(--tracking-brand);
    color: var(--display-color);
    text-decoration: none;
  }

  /* Designed mark is dark-on-black — invert so it reads on the nav. */
  .nav-mark {
    width: 2rem;
    height: 2rem;
    object-fit: contain;
    filter: invert(1);
    transition: opacity 0.2s ease;
  }

  .nav-end {
    display: none;
    grid-column: -2;
    align-items: center;
    gap: 0.5rem;
    margin-left: auto;
  }

  .nav-farm {
    font-family: var(--font-display);
    font-size: var(--text-sm);
  }

  .nav-gift {
    position: relative;
  }

  .hamburger {
    grid-column: 3;
    display: grid;
    place-items: center;
    width: 2.75rem;
    height: 2.75rem;
    margin-left: auto;
    margin-right: -0.5rem;
    border: none;
    border-radius: var(--radius-md);
    background: none;
    cursor: pointer;
  }

  .hamburger:hover {
    background: var(--control-fill);
  }

  .bars {
    position: relative;
    display: grid;
    gap: 5px;
  }

  .bar {
    width: 24px;
    height: 2px;
    border-radius: 2px;
    background: var(--display-color);
  }

  @media (min-width: 1024px) {
    .nav-end {
      display: flex;
    }

    .hamburger {
      display: none;
    }
  }

  @media (min-width: 1280px) {
    .nav-bar {
      grid-template-columns: auto auto auto 1fr;
    }
  }
</style>

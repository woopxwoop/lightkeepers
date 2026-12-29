<script lang="ts">
  /**
   * Jump links for the settings page: a sticky list on wide screens, a row of
   * chips on phones. Marks the section being read.
   */
  import { afterNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import { untrack } from "svelte";
  import { animationsEnabled } from "#lib/stores/preferences.js";
  import { watchScrollSpy, type ScrollSpy } from "#lib/ui/scroll-spy.js";

  let { links }: { links: readonly { id: string; label: string }[] } = $props();

  let navEl: HTMLElement | null = $state(null);
  let active = $state<string | null>(null);
  let spy: ScrollSpy | null = null;

  const linked = $derived(
    links.find((link) => `#${link.id}` === page.url.hash)?.id,
  );
  const current = $derived(active ?? links[0]?.id);

  $effect(() => {
    if (!navEl) return;
    const started = watchScrollSpy({
      root: navEl,
      ids: links.map((link) => link.id),
      onActive: (id) => {
        // A window tall enough for the whole page is always "at the bottom".
        const root = document.documentElement;
        if (root.scrollHeight > root.clientHeight) active = id;
      },
    });
    spy = started;
    untrack(() => linked && mark(linked));
    return () => started.destroy();
  });

  // Arriving by link, from here or from the avatar menu.
  $effect(() => {
    if (linked) mark(linked);
  });

  /**
   * Glide between sections once the page has opened where it was linked to.
   * Set on the page, not per click, so the avatar menu's links and Back glide
   * too.
   */
  let arrived = $state(false);
  afterNavigate(() => {
    arrived = true;
  });
  $effect(() => {
    if (!arrived || !$animationsEnabled) return;
    const { style } = document.documentElement;
    style.scrollBehavior = "smooth";
    return () => {
      style.scrollBehavior = "";
    };
  });

  /** Keep a chosen section marked; it may be too short to reach the top. */
  function mark(id: string) {
    active = id;
    spy?.pause();
  }
</script>

<nav class="settings-index" aria-label="On this page" bind:this={navEl}>
  {#each links as link (link.id)}
    <a
      href="#{link.id}"
      aria-current={current === link.id ? "location" : undefined}
      onclick={() => mark(link.id)}>{link.label}</a
    >
  {/each}
</nav>

<style>
  .settings-index {
    display: flex;
    gap: 0.4rem;
    overflow-x: auto;
    margin: 0 calc(-1 * var(--page-gutter));
    padding: 0 var(--page-gutter);
    scrollbar-width: none;
  }

  a {
    flex: 0 0 auto;
    padding: 0.5rem 0.9rem;
    border-radius: var(--radius-pill);
    background: var(--control-fill);
    color: var(--foreground-mid);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 500;
    text-decoration: none;
    transition: var(--control-transition);
  }

  a:hover {
    color: var(--foreground-color);
    background: var(--control-fill-hover);
  }

  a[aria-current] {
    background: var(--display-color);
    color: var(--background-color);
  }

  @media (min-width: 1024px) {
    .settings-index {
      position: sticky;
      top: calc(var(--nav-height) + 1rem);
      flex-direction: column;
      gap: 0.15rem;
      overflow: visible;
      margin: 0;
      padding: 0;
    }

    a {
      border-radius: var(--radius-md);
      background: none;
      font-size: 0.9rem;
    }

    a:hover {
      background: var(--control-fill);
    }

    a[aria-current] {
      background: var(--control-fill-hover);
      color: var(--foreground-color);
    }
  }
</style>

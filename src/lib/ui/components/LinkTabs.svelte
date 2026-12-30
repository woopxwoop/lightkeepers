<script lang="ts">
  /** Sibling pages as tabs, inside a section: the look of `SectionTabs`. */
  import { page } from "$app/state";
  import { isLinkActive, type NavLink } from "#lib/ui/nav-links.js";

  let {
    links,
    label,
    query = "",
  }: {
    links: readonly NavLink[];
    label: string;
    /** Kept when switching, e.g. "?server=os_asia". */
    query?: string;
  } = $props();
</script>

<nav class="link-tabs" aria-label={label}>
  {#each links as link (link.path)}
    <a
      href="{link.path}{query}"
      aria-current={isLinkActive(page.url.pathname, link) ? "page" : undefined}
      >{link.label}</a
    >
  {/each}
</nav>

<style>
  .link-tabs {
    display: inline-flex;
    gap: 0.2rem;
    padding: 0.2rem;
    border-radius: calc(var(--radius-md) + 0.2rem);
    background: var(--control-fill);
  }

  a {
    display: grid;
    flex: 1 1 auto;
    place-items: center;
    min-height: calc(var(--control-height) - 0.4rem);
    padding: 0 0.9rem;
    border-radius: var(--radius-md);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--foreground-mid);
    text-decoration: none;
    transition: var(--control-transition);
  }

  a:hover {
    color: var(--foreground-color);
    background: var(--control-fill-hover);
  }

  /* ADR-0012: selected = cream fill, dark text. */
  a[aria-current="page"] {
    background: var(--display-color);
    color: var(--display-ink);
  }
</style>

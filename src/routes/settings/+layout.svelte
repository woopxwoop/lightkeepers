<script lang="ts">
  import { page } from "$app/state";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import IconCloudUp from "#lib/ui/icons/IconCloudUp.svelte";
  import IconMonitor from "#lib/ui/icons/IconMonitor.svelte";
  import { settingsLinks, settingsTabFromSearch } from "#lib/ui/nav-links.js";

  let { children } = $props();

  let activeTab = $derived(settingsTabFromSearch(page.url.searchParams));
</script>

<PageShell class="settings-layout gap-6">
  <header class="page-head">
    <h1 class="page-title">Settings</h1>
  </header>

  <div class="settings-shell">
    <aside class="settings-sidebar">
      <nav class="settings-nav" aria-label="Settings sections">
        {#each settingsLinks as link (link.tab)}
          <a
            href={link.path}
            class="settings-nav-item"
            class:is-active={activeTab === link.tab}
            aria-current={activeTab === link.tab ? "page" : undefined}
          >
            <span class="settings-nav-icon" aria-hidden="true">
              {#if link.tab === "account"}
                <IconCloudUp size={18} />
              {:else}
                <IconMonitor size={18} />
              {/if}
            </span>
            {link.label}
          </a>
        {/each}
      </nav>
    </aside>

    <section class="settings-body min-w-0">
      {@render children()}
    </section>
  </div>
</PageShell>

<style>
  .page-head {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .settings-shell {
    display: grid;
    align-items: stretch;
    overflow: hidden;
    border: var(--border-width) solid rgba(255, 255, 255, 0.14);
    border-radius: var(--radius-lg);
  }

  /* Phones: sections sit in a row above the panel. */
  .settings-sidebar {
    border-bottom: var(--border-width) solid rgba(255, 255, 255, 0.14);
  }

  .settings-nav {
    display: flex;
  }

  .settings-nav-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex: 1 1 auto;
    padding: 0.75rem 1rem;
    white-space: nowrap;
    color: var(--foreground-mid);
    text-decoration: none;
    text-align: left;
    transition:
      color var(--control-duration) var(--control-ease),
      background-color var(--control-duration) var(--control-ease),
      box-shadow var(--control-duration) var(--control-ease);
  }

  .settings-nav-item:hover {
    color: var(--foreground-color);
    background: rgba(255, 255, 255, 0.06);
  }

  .settings-nav-item.is-active {
    color: var(--foreground-color);
    background: var(--surface-selected);
    box-shadow: inset 2px 0 0 var(--accent-1);
  }

  .settings-nav-icon {
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    color: currentColor;
    flex: 0 0 auto;
  }

  .settings-body {
    min-width: 0;
  }

  @media (min-width: 1024px) {
    .settings-shell {
      grid-template-columns: 180px minmax(0, 1fr);
    }

    .settings-sidebar {
      border-bottom: none;
      border-right: var(--border-width) solid rgba(255, 255, 255, 0.14);
    }

    .settings-nav {
      flex-direction: column;
    }

    .settings-nav-item + .settings-nav-item {
      border-top: var(--border-width) solid rgba(255, 255, 255, 0.1);
    }
  }
</style>

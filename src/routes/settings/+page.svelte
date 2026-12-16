<script lang="ts">
  import { authClient } from "#lib/auth-client.js";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import { accountPath, settingsLinks } from "#lib/ui/nav-links.js";
  import AccountSection from "./sections/AccountSection.svelte";
  import DeleteSection from "./sections/DeleteSection.svelte";
  import DisplaySection from "./sections/DisplaySection.svelte";
  import ImportSection from "./sections/ImportSection.svelte";
  import SettingsIndex from "./SettingsIndex.svelte";

  const session = authClient.useSession();
  const account = $derived($session.data?.user?.id ?? null);
  /** Keeps the section up to say so after the session is gone. */
  let deleted = $state(false);
  /**
   * Account whose deletion is running or unconfirmed. Its session may go at
   * any point, and the section has to stay up to say how it ended.
   */
  let deleting = $state<string | null>(null);
  const showDelete = $derived(account !== null || deleting !== null || deleted);
  const links = $derived(
    showDelete
      ? [...settingsLinks, { id: "delete", label: "Delete account" }]
      : settingsLinks,
  );
</script>

<PageShell class="gap-6">
  <header class="page-head">
    <h1 class="page-title">Settings</h1>
    <p class="page-meta">
      Characters and inventory are under
      <a class="text-link" href={accountPath}>Account</a>.
    </p>
  </header>

  <div class="settings-layout">
    <SettingsIndex {links} />
    <div class="settings-sections">
      <AccountSection />
      <ImportSection />
      <div class="settings-sections settings-tail">
        <DisplaySection />
        {#if showDelete}
          <DeleteSection
            account={deleted ? null : (account ?? deleting)}
            bind:deleting
            ondeleted={() => (deleted = true)}
          />
        {/if}
      </div>
    </div>
  </div>
</PageShell>

<style>
  .page-head {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .settings-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 1.25rem;
    align-items: start;
  }

  .settings-sections {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    min-width: 0;
  }

  /* Fills the screen below the nav, less the space under the page (shell
     padding and footer, 5rem each), so a jump to Display reaches the top. */
  .settings-tail {
    min-height: calc(100svh - var(--nav-height) - 11rem);
  }

  @media (min-width: 1024px) {
    .settings-layout {
      grid-template-columns: 11rem minmax(0, 47.5rem);
      gap: 2.5rem;
    }
  }
</style>

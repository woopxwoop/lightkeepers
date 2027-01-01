<script lang="ts">
  /**
   * Root shell: seed stores from SSR, then bootstrapClient on mount
   * (background /api/static warm). Synced documents (roster, goals, ignored) follow
   * the session from here. Page chrome is NavBar + slot.
   */
  import { afterNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import { onMount, untrack } from "svelte";
  import { fly } from "svelte/transition";
  import { cubicOut } from "svelte/easing";
  import type { Character } from "#lib/definitions.js";
  import {
    bootstrapClient,
    seedClientStores,
  } from "#lib/app/bootstrapClient.js";
  import { goalsSync, watchGoalsConflicts } from "#lib/app/goals-sync.js";
  import { ignoredSync } from "#lib/app/ignored-sync.js";
  import {
    feedRosterStores,
    rosterSync,
    watchRosterConflicts,
  } from "#lib/app/roster-sync.js";
  import { checkNewCodesWhenIdle } from "#lib/app/new-codes.js";
  import { importProblem } from "#lib/app/import-problem.js";
  import { clearRosterInventory } from "#lib/app/roster-inventory.js";
  import {
    cancelGoalsSyncConflict,
    goalsSyncConflict,
  } from "#lib/app/goals-sync-conflict.js";
  import {
    cancelRosterSyncConflict,
    rosterSyncConflict,
  } from "#lib/app/roster-sync-conflict.js";
  import { authClient } from "#lib/auth-client.js";
  import { installChunkLoadRecovery } from "#lib/app/chunkLoadRecovery.js";
  import { installDebugHitTest } from "#lib/app/debugHitTest.js";
  import { rememberNavigation } from "#lib/nav-history.js";
  import { clearOrphanBodyScrollLock } from "#lib/ui/body-scroll-lock.js";
  import {
    displayPreferences,
    applyThemeColors,
    initDisplayPreferences,
    backgroundVisible,
    syncBackgroundToPath,
  } from "#lib/stores/preferences.js";
  import { settingsPath } from "#lib/ui/nav-links.js";
  import NavBar from "#lib/ui/NavBar.svelte";
  import PatchNotesPopup from "#lib/ui/components/PatchNotesPopup.svelte";
  import LoadOnFirstOpen from "#lib/ui/components/LoadOnFirstOpen.svelte";
  import { codesOpen } from "#lib/codes/codes-open.js";
  import { plannerItineraryOpen } from "#lib/planner/planner-itinerary-open.js";
  import GoalsSyncConflictPopup from "#lib/ui/components/GoalsSyncConflictPopup.svelte";
  import ImportProblemPopup from "#lib/ui/components/ImportProblemPopup.svelte";
  import RosterSyncConflictPopup from "#lib/ui/components/RosterSyncConflictPopup.svelte";
  import { resolve } from "$app/paths";
  import { DISCORD_INVITE_URL } from "#lib/site.js";
  import LighthouseBackground from "#lib/ui/components/LighthouseBackground.svelte";
  import { browser } from "$app/env";
  import "../app.css";

  const patchNotesPath = resolve("patch-notes");

  if (typeof window !== "undefined") {
    installChunkLoadRecovery();
  }

  afterNavigate(({ from, shallow, type }) => {
    if (shallow && type === "goto") return;

    rememberNavigation(from?.url);
    clearOrphanBodyScrollLock();
  });

  let { data, children } = $props();
  let characters: Character[] = $derived(data.characters);

  const session = authClient.useSession();
  const rosterView = rosterSync().view;
  /** Account the per-account caches (inventory, open popup) belong to. */
  let lastUserId: string | null | undefined = undefined;
  $effect(() => {
    if ($session.isPending) return;
    const id = $session.data?.user?.id ?? null;
    // Synced documents follow every settled session, the first one included.
    // Each account reads and writes only its own slot.
    // Close the previous account's prompt before switching, so the next
    // account's open question is not dismissed as soon as it appears.
    if (lastUserId !== undefined && lastUserId !== id) {
      clearRosterInventory();
      cancelRosterSyncConflict();
      cancelGoalsSyncConflict();
    }
    goalsSync().setAccount(id);
    rosterSync().setAccount(id);
    ignoredSync().setAccount(id);
    // An error means the session is unknown, not that the player signed out.
    if (!$session.error) void ignoredSync().forgetOthers();
    lastUserId = id;
  });

  // Pages read `charactersOwned`; it is fed from the roster document only.
  $effect(() => {
    feedRosterStores(characters, $rosterView);
  });

  // Route defaults while following route; after a manual toggle, persisted choice wins.
  syncBackgroundToPath(page.url.pathname);
  $effect(() => {
    syncBackgroundToPath(page.url.pathname);
  });

  // Version globals are module-level and child effects can run before this
  // layout's, so seed them before those components exist. The roster and
  // charactersHydrated wait for the session (feedRosterStores), so
  // /characters still renders LoadingState for the server HTML.
  if (browser) {
    untrack(() =>
      seedClientStores({
        abyssVersionNumber: data.abyssVersionNumber,
        stygianVersionNumber: data.stygianVersionNumber,
      }),
    );
  }
  $effect(() => {
    seedClientStores({
      abyssVersionNumber: data.abyssVersionNumber,
      stygianVersionNumber: data.stygianVersionNumber,
    });
  });

  // Returning to the tab re-reads synced documents so an edit starts from the
  // newest copy. A read never sends; unsent edits are merged and stay unsent.
  onMount(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible" || $session.isPending) return;
      void goalsSync().refresh();
      void rosterSync().refresh();
      void ignoredSync().refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    // The roster's "Use cloud / Upload this device" question → popup.
    const stopConflicts = watchRosterConflicts(() => characters);
    const stopGoalsConflicts = watchGoalsConflicts();
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      stopConflicts();
      stopGoalsConflicts();
    };
  });

  onMount(checkNewCodesWhenIdle);

  onMount(() => {
    const detachDebug = installDebugHitTest();
    initDisplayPreferences();
    syncBackgroundToPath(page.url.pathname);

    bootstrapClient({
      abyssVersionNumber: data.abyssVersionNumber,
      stygianVersionNumber: data.stygianVersionNumber,
    });

    return detachDebug;
  });

  $effect(() => {
    applyThemeColors(document.documentElement, $displayPreferences.themeColors);
  });
</script>

<svelte:head>
  <title>{page.data.seo?.title ?? "Lightkeepers"}</title>
  <meta
    name="description"
    content={page.data.seo?.description ??
      "Genshin Impact team and character recommendations"}
  />
</svelte:head>

<div class="relative min-h-screen w-full flex flex-col items-center">
  <LighthouseBackground
    visible={$backgroundVisible}
    home={page.url.pathname === `/`}
  />
  <NavBar />
  <!-- On-demand sheets: loaded on first open, kept out of every page's upfront JS/CSS. -->
  <LoadOnFirstOpen
    when={$plannerItineraryOpen}
    load={() => import("#lib/ui/components/PlannerItinerarySheet.svelte")}
    onfail={() => plannerItineraryOpen.set(false)}
  />
  <LoadOnFirstOpen
    when={$codesOpen}
    load={() => import("#lib/ui/components/CodesSheet.svelte")}
    onfail={() => codesOpen.set(false)}
  />
  {#if $rosterSyncConflict}
    <RosterSyncConflictPopup />
  {:else if $goalsSyncConflict}
    <GoalsSyncConflictPopup />
  {:else if $importProblem && page.url.pathname !== settingsPath}
    <ImportProblemPopup />
  {/if}
  <PatchNotesPopup note={data.latestPatchNote} />

  <div class="w-full" style="height: calc(var(--nav-height) - 1rem);"></div>
  <div class="w-full flex flex-col items-center pt-6 md:pt-8">
    {#key page.url.pathname}
      <div
        class="w-full flex flex-col items-center"
        in:fly={{ y: 12, duration: 280, easing: cubicOut }}
      >
        {@render children()}
      </div>
    {/key}
  </div>

  <!-- Footer -->
  <footer
    class="w-full flex flex-col items-center gap-2 py-8 mt-auto text-xs text-center"
    style="color: var(--foreground-mid);"
  >
    <div class="flex flex-wrap items-center justify-center gap-2">
      <span>© Lightkeepers</span>
      <span aria-hidden="true">·</span>
      <a href={patchNotesPath} class="footer-link text-link">Patch notes</a>
      <span aria-hidden="true">·</span>
      <a
        href="https://github.com/woopxwoop/lightkeepers"
        target="_blank"
        rel="noopener noreferrer"
        class="footer-link text-link"
      >
        GitHub
      </a>
      <span aria-hidden="true">·</span>
      <a
        href={DISCORD_INVITE_URL}
        target="_blank"
        rel="noopener noreferrer"
        class="footer-link text-link"
      >
        Discord
      </a>
    </div>
    <p class="px-4">
      © All rights reserved by COGNOSPHERE. Other properties belong to their
      respective owners.
    </p>
  </footer>
</div>

<style>
  .footer-link {
    /* Cream, not gold — the footer sits on the black page base. */
    color: var(--foreground-color);
  }
</style>

<script lang="ts">
  /** The player's own endgame results, from the desktop app. */
  import { authClient } from "#lib/auth-client.js";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import {
    createBattlesState,
    setBattlesState,
  } from "./battles-view/battles-state.svelte.js";

  let { data, children } = $props();

  const session = authClient.useSession();
  setBattlesState(
    createBattlesState({
      account: () => $session.data?.user?.id ?? null,
      signingIn: () => $session.isPending,
      characters: () => data.characters,
    }),
  );
</script>

<PageShell class="gap-5">
  <SectionTabs section="account" />
  {@render children()}
</PageShell>

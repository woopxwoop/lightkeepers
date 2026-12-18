<script lang="ts">
  /**
   * A character's own page: the drawer's view at full width, rendered on the
   * server for search engines and shared links.
   */
  import { dev } from "$app/env";
  import { useRosterDraft } from "#lib/app/roster-draft.svelte.js";
  import { animationsEnabled } from "#lib/stores/preferences.js";
  import Button from "#lib/ui/components/Button.svelte";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import PageTrail from "#lib/ui/components/PageTrail.svelte";
  import type { Character } from "#lib/definitions.js";
  import CharacterPane from "../CharacterPane.svelte";
  import RosterDraftBar from "../RosterDraftBar.svelte";
  import { confirmLeavingUnsaved } from "../unsaved-roster.js";

  let { data } = $props();
  let mapping = $derived(data.mapping as Map<string, Character>);
  let characters = $derived((data.characters ?? []) as Character[]);

  const roster = useRosterDraft(() => characters);
  confirmLeavingUnsaved(roster);

  let buildResearchOpen = $state(false);
</script>

<PageShell class="char-detail {$animationsEnabled ? '' : 'no-page-anim'}">
  <div class="page-head">
    <PageTrail
      items={[
        { label: "Characters", href: "/characters" },
        { label: data.kit.name },
      ]}
    />
    {#if dev}
      <Button variant="secondary" onclick={() => (buildResearchOpen = true)}
        >Build</Button
      >
    {/if}
  </div>
  <CharacterPane
    nameId={data.kit.name_id}
    {mapping}
    {roster}
    loaded={data}
    beta={data.kitChannel === "beta"}
  />
</PageShell>

<RosterDraftBar {roster} />

{#if dev}
  <!-- Dev-only: dynamic import keeps research out of production chunks. -->
  {#await import("#lib/ui/components/BuildResearchSheet.svelte") then { default: BuildResearchSheet }}
    <BuildResearchSheet
      bind:open={buildResearchOpen}
      focusNameId={data.kit.name_id}
      characterName={data.kit.name}
    />
  {/await}
{/if}

<style>
  .page-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 2.25rem;
    margin-bottom: var(--space-2);
  }

  :global(.char-detail) {
    --border-subtle: rgba(255, 255, 255, 0.14);
    --border-default: rgba(255, 255, 255, 0.24);
    --border-strong: rgba(255, 255, 255, 0.45);
  }

  :global(.char-detail.no-page-anim) {
    --sk-animation: none;
    --pulse-animation: none;
  }
</style>

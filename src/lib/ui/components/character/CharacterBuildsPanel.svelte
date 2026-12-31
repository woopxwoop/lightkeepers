<script lang="ts">
  import { onMount } from "svelte";
  import CharacterUsefulLinks from "#lib/ui/components/character/CharacterUsefulLinks.svelte";
  import EquipmentSections from "#lib/ui/components/character/builds-panel/EquipmentSections.svelte";
  import StatsSections from "#lib/ui/components/character/builds-panel/StatsSections.svelte";
  import UpgradePriorities from "#lib/ui/components/character/builds-panel/UpgradePriorities.svelte";
  import StatGoalsSection from "#lib/ui/components/character/builds-panel/StatGoalsSection.svelte";
  import SegmentedControl from "#lib/ui/components/SegmentedControl.svelte";
  import { loadWornGear } from "#lib/app/worn-summary.js";
  import { buildGuide, buildSummary } from "#lib/characters/build-summary.js";
  import { wornBuildId, type WornGear } from "#lib/roster/worn-build.js";
  import { charactersOwned } from "#lib/stores/roster.js";
  import {
    CRIMSON_WITCH_FAVICON_URL,
    type CrimsonWitchLink,
  } from "#lib/utils.js";
  import type { CharacterKit } from "#lib/types/character-kit.js";
  import type { CharacterIndex } from "#lib/types/investment.js";
  import type { CharacterOwned } from "#lib/definitions.js";

  let {
    kit,
    builds,
    summaryStale,
    buildsUnavailable = false,
    elColor,
    goodKey,
    goodKeyMap,
    crimsonWitchLinks,
  }: {
    kit: CharacterKit;
    builds: CharacterIndex | null;
    summaryStale: boolean;
    buildsUnavailable?: boolean;
    elColor: string;
    goodKey: string;
    goodKeyMap: Map<string, CharacterOwned>;
    crimsonWitchLinks: CrimsonWitchLink[];
  } = $props();

  let gear = $state.raw<Omit<WornGear, "roster">>();
  onMount(() => {
    void loadWornGear().then((loaded) => (gear = loaded));
  });

  let options = $derived(
    builds?.builds?.map(({ id, name }) => ({ value: id, label: name })) ?? [],
  );
  /** What they wear, else the guide's first, until they pick for this character. */
  let picked = $state.raw<{ key: string; id: string }>();
  let worn = $derived(
    gear &&
      wornBuildId(builds, kit.name_id, { roster: $charactersOwned, ...gear }),
  );
  let buildId = $derived(
    (picked?.key === goodKey ? picked.id : worn) ?? options[0]?.value ?? "",
  );
  let shown = $derived(builds && buildSummary(builds, buildId));
  let guide = $derived(buildGuide(gear?.guides?.get(goodKey), buildId));
</script>

<div
  role="tabpanel"
  id="tabpanel-builds"
  aria-labelledby="tab-builds"
  tabindex="0"
>
  {#if shown}
    {#if options.length > 1}
      <div class="build-switch">
        <SegmentedControl
          {options}
          bind:value={() => buildId, (id) => (picked = { key: goodKey, id })}
          fill
          aria-label="Build"
        />
      </div>
    {/if}
    <EquipmentSections builds={shown} {guide} {elColor} />
    <StatsSections builds={shown} {guide} {elColor} />
    <UpgradePriorities {kit} builds={shown} />
    <StatGoalsSection {kit} builds={shown} {goodKey} {goodKeyMap} />

    {#if shown.notes}
      <section class="board-section notes-section">
        <h2 class="section-title">Notes</h2>
        <p class="build-notes">{shown.notes}</p>
      </section>
    {/if}
  {:else}
    <section class="board-section">
      <p class="muted-note builds-empty-msg">
        {#if buildsUnavailable}
          Could not load builds right now.
        {:else if summaryStale}
          {kit.name}'s kit changed recently, so our build numbers are out of
          date.
        {:else}
          No Lightkeepers build summary for {kit.name} yet.
        {/if}
      </p>
      {#if crimsonWitchLinks.length === 1 && crimsonWitchLinks[0]}
        <p class="builds-try">
          <span>Try:</span>
          <a
            class="useful-link-cta"
            href={crimsonWitchLinks[0].url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <img
              class="useful-link-icon"
              src={CRIMSON_WITCH_FAVICON_URL}
              alt=""
              width="32"
              height="32"
              loading="lazy"
              referrerpolicy="no-referrer"
            />
            Crimson Witch build guide
          </a>
        </p>
      {:else if crimsonWitchLinks.length > 1}
        <p class="builds-try">Try:</p>
        <CharacterUsefulLinks links={crimsonWitchLinks} />
      {/if}
    </section>
  {/if}
</div>

<style>
  .build-switch {
    padding: 16px 16px var(--space-3);
  }

  .muted-note {
    font-size: var(--text-xs);
    color: var(--foreground-mid);
  }

  .builds-empty-msg {
    margin-bottom: var(--space-4);
    font-size: var(--text-sm);
  }

  .builds-try {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem 0.65rem;
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .useful-link-icon {
    width: 2.5rem;
    height: 2.5rem;
    object-fit: contain;
    flex-shrink: 0;
    border-radius: var(--radius-sm);
  }

  .useful-link-cta {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: var(--text-sm);
    font-weight: 500;
    color: var(--foreground-color);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .useful-link-cta .useful-link-icon {
    width: 2rem;
    height: 2rem;
  }

  .useful-link-cta:hover {
    text-decoration-thickness: 2px;
  }

  .build-notes {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
    line-height: 1.55;
    max-width: 42rem;
    white-space: pre-wrap;
  }
</style>

<script lang="ts">
  /**
   * Pick the emote that represents a character. With `nameId`, opens straight
   * on that character and closes after a pick; without it, starts on a
   * character grid and returns there.
   */
  import { tick } from "svelte";
  import { loadEmoteIndex } from "#lib/app/emotes.js";
  import {
    characterHeadshotUrl,
    chosenEmoteId,
    emoteImageUrl,
    emotesFor,
    findEmote,
    HEADSHOT,
    withEmoteChoice,
  } from "#lib/characters/emotes.js";
  import {
    displayPreferences,
    setDisplayPreferences,
    shownEmotes,
  } from "#lib/stores/preferences.js";
  import { charactersOwned } from "#lib/stores/roster.js";
  import type { EmoteIndex } from "#lib/types/emote.js";
  import Button from "#lib/ui/components/Button.svelte";
  import PickModal from "#lib/ui/components/PickModal.svelte";
  import { getCharacterPortrait } from "#lib/utils.js";

  let {
    open,
    nameId = null,
    onClose,
  }: {
    open: boolean;
    nameId?: string | null;
    onClose: () => void;
  } = $props();

  let index = $state.raw<EmoteIndex | null>(null);
  let failed = $state(false);
  let picked = $state<string | null>(null);
  let query = $state("");

  let activeNameId = $derived(nameId ?? picked);
  let character = $derived(
    $charactersOwned.find((c) => c.name_id === activeNameId),
  );
  let emotes = $derived(
    index && activeNameId ? emotesFor(index, activeNameId) : [],
  );
  let selected = $derived(
    findEmote(emotes, chosenEmoteId($shownEmotes, activeNameId))?.id ??
      HEADSHOT,
  );

  let options = $derived.by(() => {
    const catalog = index;
    if (!catalog) return [];
    if (!activeNameId) {
      return $charactersOwned
        .filter((c) => emotesFor(catalog, c.name_id).length > 0)
        .map((c) => ({ value: c.name_id, label: c.name ?? c.name_id }))
        .sort((a, b) => a.label.localeCompare(b.label));
    }
    if (emotes.length === 0) return [];
    return [
      { value: HEADSHOT, label: "Headshot" },
      ...emotes.map((e) => ({ value: e.id, label: e.name })),
    ];
  });

  let emptyText = $derived(
    failed
      ? "Couldn't load emotes."
      : !index
        ? "Loading emotes…"
        : activeNameId && emotes.length === 0
          ? "No emotes for this character yet."
          : "No matches.",
  );

  /** Character step: what each one shows now. Emote step: the choice itself. */
  function tileSrc(value: string): string {
    if (!activeNameId) {
      return characterHeadshotUrl($shownEmotes, value);
    }
    return value === HEADSHOT
      ? getCharacterPortrait(activeNameId)
      : emoteImageUrl(value, 128);
  }

  async function load() {
    failed = false;
    try {
      index = await loadEmoteIndex();
    } catch {
      failed = true;
    }
  }

  $effect(() => {
    if (!open) return;
    picked = null;
    query = "";
    void load();
  });

  /** The clicked tile unmounts between steps, so put focus back in the dialog. */
  async function showStep(next: string | null) {
    picked = next;
    query = "";
    await tick();
    document.querySelector<HTMLElement>(".pick-search")?.focus();
  }

  function choose(value: string) {
    if (!activeNameId) {
      void showStep(value);
      return;
    }
    setDisplayPreferences({
      characterEmotes: withEmoteChoice(
        $displayPreferences.characterEmotes,
        activeNameId,
        value,
      ),
    });
    if (nameId) onClose();
    else void showStep(null);
  }
</script>

<PickModal
  {open}
  title={activeNameId
    ? `${character?.name ?? "Character"} emotes`
    : "Choose a character"}
  searchPlaceholder={activeNameId ? "Search emote…" : "Search character…"}
  {options}
  selected={activeNameId ? selected : undefined}
  {emptyText}
  bind:query
  {onClose}
  onChoose={choose}
>
  {#snippet toolbar()}
    {#if failed}
      <Button onclick={load}>Retry</Button>
    {:else if picked && !nameId}
      <Button onclick={() => showStep(null)}>All characters</Button>
    {/if}
  {/snippet}
  {#snippet filters()}
    <p class="section-lede">
      Emotes replace the headshot in lists and other small spots.
    </p>
  {/snippet}
  {#snippet tile(opt)}
    <img
      class="face"
      src={tileSrc(opt.value)}
      alt=""
      loading="lazy"
      decoding="async"
    />
  {/snippet}
</PickModal>

<style>
  .face {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
    /* Clear of the name strip. */
    padding: 0.35rem 0.35rem 1.5rem;
    box-sizing: border-box;
  }
</style>

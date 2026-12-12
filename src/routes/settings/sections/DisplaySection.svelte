<script lang="ts">
  import { page } from "$app/state";
  import { EMOTE_PACK } from "#lib/characters/emote-pack.js";
  import { emoteImageUrl, HEADSHOT } from "#lib/characters/emotes.js";
  import {
    displayPreferences,
    setBackgroundApplyToHome,
    setBackgroundVisible,
    setDisplayPreferences,
    type IconStyle,
  } from "#lib/stores/preferences.js";
  import Button from "#lib/ui/components/Button.svelte";
  import EmotePickerModal from "#lib/ui/components/EmotePickerModal.svelte";
  import Toggle from "#lib/ui/components/Toggle.svelte";
  import {
    getCharacterCard,
    getCharacterCoop,
    getCharacterPortrait,
    getSiteBackgroundUrl,
  } from "#lib/utils.js";
  import EmoteExamples from "./EmoteExamples.svelte";
  import PreviewChoice from "./PreviewChoice.svelte";
  import SettingsRow from "./SettingsRow.svelte";
  import SettingsSection from "./SettingsSection.svelte";
  import ThemeColors from "./ThemeColors.svelte";

  const iconStyles: { value: IconStyle; label: string }[] = [
    { value: "coop", label: "Portrait" },
    { value: "tcg", label: "TCG card" },
  ];
  const ICON_SAMPLE = "Wriothesley";
  const iconArt: Record<IconStyle, string> = {
    coop: getCharacterCoop(ICON_SAMPLE),
    tcg: getCharacterCard(ICON_SAMPLE),
  };
  const backgrounds = [
    { value: "lighthouse", label: "Lighthouse" },
    { value: "solid", label: "Solid" },
  ] as const;

  const emoteSets = [
    { value: "headshots", label: "Headshots" },
    { value: "pack", label: "Dev’s picks" },
  ] as const;
  const packSample = Object.entries(EMOTE_PACK).slice(0, 3);

  let emotesOpen = $state(false);
  /** Set when an example opened the picker on its character. */
  let emoteFor = $state<string | null>(null);
  let colorsOpen = $state(false);

  const emoteCount = $derived(
    Object.values($displayPreferences.characterEmotes).filter(
      (emote) => emote !== HEADSHOT,
    ).length,
  );

  function openEmotes(nameId: string | null) {
    emoteFor = nameId;
    emotesOpen = true;
  }
</script>

<SettingsSection id="display" title="Display">
  <SettingsRow
    stacked
    label="Character icons"
    hint={$displayPreferences.iconStyle === "tcg"
      ? "Characters without a card yet show their portrait"
      : undefined}
  >
    <PreviewChoice
      label="Character icons"
      columns={3}
      options={iconStyles}
      value={$displayPreferences.iconStyle}
      onchange={(iconStyle) => setDisplayPreferences({ iconStyle })}
    >
      {#snippet preview(style)}
        <span
          class="icon-preview {style}"
          style:background-image="url('{iconArt[style]}')"
        ></span>
      {/snippet}
    </PreviewChoice>
  </SettingsRow>

  <SettingsRow
    stacked
    label="Character emotes"
    hint={emoteCount > 0
      ? `Shown in lists and other small spots. You picked ${emoteCount} yourself.`
      : "Shown in lists and other small spots"}
  >
    <PreviewChoice
      label="Character emotes"
      options={emoteSets}
      value={$displayPreferences.emotePackEnabled ? "pack" : "headshots"}
      onchange={(value) =>
        setDisplayPreferences({ emotePackEnabled: value === "pack" })}
    >
      {#snippet preview(set)}
        <span class="faces-preview">
          {#each packSample as [art, emote] (art)}
            <img
              src={set === "pack"
                ? emoteImageUrl(emote, 128)
                : getCharacterPortrait(art)}
              alt=""
              loading="lazy"
              decoding="async"
            />
          {/each}
        </span>
      {/snippet}
    </PreviewChoice>
    <EmoteExamples onpick={openEmotes} />
    <Button onclick={() => openEmotes(null)}>Pick your own…</Button>
  </SettingsRow>

  <SettingsRow
    stacked
    label="Background"
    hint="The lighthouse in the nav bar switches this too"
  >
    <PreviewChoice
      label="Background"
      options={backgrounds}
      value={$displayPreferences.backgroundEnabled ? "lighthouse" : "solid"}
      onchange={(value) =>
        setBackgroundVisible(value === "lighthouse", page.url.pathname)}
    >
      {#snippet preview(background)}
        <span
          class="background-preview"
          style:background-image={background === "lighthouse"
            ? `linear-gradient(rgb(0 0 0 / 55%), rgb(0 0 0 / 55%)), url("${getSiteBackgroundUrl()}")`
            : undefined}
        ></span>
      {/snippet}
    </PreviewChoice>
  </SettingsRow>

  <SettingsRow
    label="Use this background on the home page"
    hint="When off, home always shows the lighthouse"
  >
    <Toggle
      pressed={$displayPreferences.backgroundApplyToHome}
      aria-label="Use this background on the home page"
      onclick={() =>
        setBackgroundApplyToHome(
          !$displayPreferences.backgroundApplyToHome,
          page.url.pathname,
        )}
    />
  </SettingsRow>

  <SettingsRow
    label="Animations"
    hint="Always off when your system asks for reduced motion"
  >
    <Toggle
      pressed={$displayPreferences.animationsEnabled}
      aria-label="Animations"
      onclick={() =>
        setDisplayPreferences({
          animationsEnabled: !$displayPreferences.animationsEnabled,
        })}
    />
  </SettingsRow>

  <SettingsRow
    label="Colors"
    hint={$displayPreferences.themeColors ? "Custom" : "Default"}
  >
    <Button
      aria-expanded={colorsOpen}
      onclick={() => (colorsOpen = !colorsOpen)}
      >{colorsOpen ? "Done" : "Custom…"}</Button
    >
  </SettingsRow>
  {#if colorsOpen}
    <ThemeColors />
  {/if}
</SettingsSection>

<EmotePickerModal
  open={emotesOpen}
  nameId={emoteFor}
  onClose={() => (emotesOpen = false)}
/>

<style>
  .icon-preview {
    display: block;
    aspect-ratio: 3 / 4;
    background-position: center;
    background-size: cover;
  }

  .icon-preview.coop {
    background-position: center 22%;
    background-size: 220%;
  }

  .icon-preview.tcg {
    background-position: top center;
  }

  .faces-preview {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.25rem;
    padding: 0.6rem;
    background: var(--background-mid);
  }

  .faces-preview img {
    width: 100%;
    aspect-ratio: 1;
    object-fit: contain;
  }

  .background-preview {
    display: block;
    aspect-ratio: 16 / 9;
    background-color: var(--background-color);
    background-position: center;
    background-size: cover;
  }
</style>

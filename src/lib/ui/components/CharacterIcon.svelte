<script lang="ts">
  import avatarImg from "#lib/assets/default-avatar.jpg";
  import type { CharacterPortraitRef } from "#lib/definitions.js";
  import {
    hasTcgCard,
    loadTcgCardIds,
    tcgCardIndexVersion,
  } from "#lib/app/tcg-cards.js";
  import { chosenEmoteId, emoteImageUrl } from "#lib/characters/emotes.js";
  import { displayPreferences } from "#lib/stores/preferences.js";
  import {
    getCharacterPortrait,
    getCharacterCoop,
    getCharacterCard,
    characterCoopSrcset,
  } from "#lib/utils.js";

  let {
    character,
    zoom = 1,
    /** An explicit style always shows that art; "preference" also honours a picked emote. */
    iconStyle = "preference",
    /** Prefer eager for above-the-fold teams; lazy can stall until scroll/focus under transforms. */
    loading = "eager",
    /**
     * Layout width of the frame, as an `<img sizes>` value. When set, coop art
     * comes from a `srcset` of downscaled copies instead of the 1024px original.
     */
    sizes,
  }: {
    character: CharacterPortraitRef | undefined;
    zoom?: number;
    iconStyle?: "preference" | "enka" | "coop" | "tcg";
    loading?: "lazy" | "eager";
    sizes?: string;
  } = $props();

  $effect(() => {
    if (!character)
      console.error("invalid character passed in as prop to CharacterIcon");
  });

  let resolvedIconStyle = $derived(
    iconStyle === "preference" ? $displayPreferences.iconStyle : iconStyle,
  );
  let emoteFailed = $state(false);
  let emoteId = $derived(
    iconStyle === "preference"
      ? chosenEmoteId($displayPreferences.characterEmotes, character?.name_id)
      : null,
  );
  let useEnkaIcon = $derived(resolvedIconStyle === "enka");
  let useTcg = $derived(resolvedIconStyle === "tcg");
  let useEmote = $derived(emoteId !== null && !emoteFailed);

  // Warm the TCG availability index once icons ask for cards.
  $effect(() => {
    if (useTcg && !useEmote) void loadTcgCardIds();
  });

  // When the TCG card image 404s, we fall back to the coop portrait.  But the
  // coop image needs the coop container styling (higher zoom, different origin)
  // — so we track whether the fallback fired and swap the container class.
  let tcgFailed = $state(false);
  let assetFailed = $state(false);
  /** A missing thumbnail falls back to the original, not the default avatar. */
  let thumbFailed = $state(false);
  let settled = $state(false);
  let characterKey = $state("");
  let imgEl: HTMLImageElement | undefined = $state();

  // Only reset the fallback and transition guard when the character or icon
  // style actually changes — avoids replaying the TCG→coop fallback cycle
  // when the parent re-renders with the same character (e.g., after Cancel).
  $effect(() => {
    const key = `${character?.name_id ?? ""}:${resolvedIconStyle}:${emoteId ?? ""}`;
    if (key !== characterKey) {
      characterKey = key;
      tcgFailed = false;
      emoteFailed = false;
      assetFailed = false;
      thumbFailed = false;
      settled = false;
    }
  });

  // If the image was already cached (complete before onload attached),
  // settle immediately so the transition guard doesn't persist forever.
  $effect(() => {
    characterKey;
    if (imgEl?.complete && imgEl.naturalWidth > 0 && !settled) {
      onImgSettled();
    }
  });

  function onImgSettled() {
    requestAnimationFrame(() => {
      settled = true;
    });
  }

  /** null = index not ready yet (may probe); false = skip card URL. */
  let tcgAvailable = $derived.by(() => {
    void $tcgCardIndexVersion;
    return hasTcgCard(character?.name_id);
  });

  let useTcgArt = $derived(useTcg && !tcgFailed && tcgAvailable !== false);

  let imgSrc = $derived(
    assetFailed || !character?.name_id
      ? avatarImg
      : useEmote && emoteId
        ? emoteImageUrl(emoteId)
        : useEnkaIcon
          ? getCharacterPortrait(character.name_id)
          : useTcgArt
            ? getCharacterCard(character.name_id)
            : getCharacterCoop(character.name_id),
  );

  /** Whether the coop container styling should be used (including TCG fallback). */
  let useCoopContainer = $derived(!useEnkaIcon && !useTcgArt);

  /**
   * Matches `.icon-container-coop img`'s `scale(2 * --czoom)`. Off for emotes:
   * a `srcset` would win over the emote's `src`.
   */
  let srcset = $derived(
    sizes &&
      useCoopContainer &&
      !useEmote &&
      !thumbFailed &&
      !assetFailed &&
      character?.name_id
      ? characterCoopSrcset(character.name_id, 2 * zoom)
      : undefined,
  );
</script>

<div
  class="relative icon-root"
  class:icon-container-tcg={useTcgArt}
  class:icon-container-coop={useCoopContainer}
  class:icon-container-compact={useEnkaIcon}
  class:icon-container-emote={useEmote}
  style:--czoom={zoom}
>
  <img
    bind:this={imgEl}
    src={imgSrc}
    {srcset}
    sizes={srcset ? sizes : undefined}
    alt={character?.name ?? "Character"}
    {loading}
    decoding="async"
    style={settled ? "" : "transition: none"}
    onerror={() => {
      // A missing emote falls back to the usual art.
      if (useEmote) {
        emoteFailed = true;
        return;
      }
      if (srcset) {
        thumbFailed = true;
        return;
      }
      if (useTcgArt && !tcgFailed) {
        tcgFailed = true;
        // Don't settle yet — the coop fallback image hasn't loaded.
        // Let the new image's own onload/onerror settle the component
        // so the transition: none guard stays active during the swap.
        return;
      }
      // Final fallback — keep the reserved frame even if the asset is missing.
      if (!assetFailed) {
        assetFailed = true;
        return;
      }
      onImgSettled();
    }}
    onload={onImgSettled}
  />
</div>

<style>
  /* Frame height comes from aspect-ratio; the image renders in normal flow
     at its natural scale (no object-fit) so crops/zoom match the original
     transform-based styling. */
  .icon-root {
    width: 100%;
    overflow: hidden;
  }

  .icon-root img {
    display: block;
    width: 100%;
  }

  /* ── Coop portrait & TCG card (shared 3:4 container) ──────────── */

  .icon-container-coop,
  .icon-container-tcg {
    aspect-ratio: 3 / 4;
  }

  .icon-container-coop img {
    transform-origin: 50% 15%;
    object-position: center 30%;
    transform: scale(calc(2 * var(--czoom)));
  }

  /* ── TCG card (less zoom) ────────────────────────────────────── */

  .icon-container-tcg img {
    /* Top of frame = top of card art (also when parents force object-fit: cover). */
    transform-origin: 50% 0%;
    /* Never below 1: a zoomed-out card would leave bands at the frame's sides. */
    transform: scale(max(1, 1.2 * var(--czoom)));
    object-position: top center;
  }

  /* ── Enka headshot (square) ──────────────────────────────────── */

  .icon-container-compact {
    aspect-ratio: 1;
  }

  /* ── Emote (whole sticker inside whichever frame the style uses) ─ */

  .icon-root.icon-container-emote img {
    height: 100%;
    object-fit: contain;
    object-position: center;
    transform: none;
  }
</style>

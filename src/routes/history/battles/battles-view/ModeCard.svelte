<script lang="ts">
  /** How a mode's newest season went. */
  import { MODE_NAMES, type ModeCard } from "#lib/boards/battle-history.js";
  import IconChevronDown from "#lib/ui/icons/IconChevronDown.svelte";
  import { battlesState } from "./battles-state.svelte.js";
  import { modePath } from "./mode-links.js";
  import ModeArt from "./ModeArt.svelte";
  import ResultText from "./ResultText.svelte";

  let {
    card,
    blank = false,
  }: {
    card: ModeCard;
    /** Art and name only, when nothing is saved in any mode. */
    blank?: boolean;
  } = $props();

  const battles = battlesState();
  let season = $derived(card.season);
  /** "v7.3 · Dire", "December 2026 · Floor 12" */
  let when = $derived(
    season &&
      [season.title, card.mode === "abyss" ? "Floor 12" : season.difficulty]
        .filter(Boolean)
        .join(" · "),
  );
</script>

<section class="card" class:blank aria-label={MODE_NAMES[card.mode]}>
  <span class="art" class:dim={!season && !blank}>
    <ModeArt art={card.art} />
  </span>
  <div class="body">
    <h2>{MODE_NAMES[card.mode]}</h2>
    {#if season}
      <p class="results">
        <ResultText result={season.result} />
        {#if season.arcana}
          {@const { value, total, plus } = season.arcana}
          <span class="arcana">
            <span class="count">
              {value}{plus ? "+" : ""}
              {#if total}<span class="of">/ {total}</span>{/if}
            </span>
            Arcana
          </span>
        {/if}
      </p>
      <p class="when">{when}</p>
      <div class="foot">
        {#if card.note}<p class="note">{card.note}</p>{/if}
        <a class="control" href="{modePath(card.mode)}{battles.query}">
          All seasons<span class="sr-only"> of {MODE_NAMES[card.mode]}</span>
          <IconChevronDown size={14} class="-rotate-90" />
        </a>
      </div>
    {:else if !blank}
      <p class="results">
        <ResultText result={{ kind: "none", text: "Nothing yet" }} />
      </p>
      <p class="note">Play it with the desktop app open</p>
    {/if}
  </div>
</section>

<style>
  .card {
    container-type: inline-size;
    position: relative;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: var(--background-mid);
  }

  .art {
    position: relative;
    display: block;
    aspect-ratio: 2;
  }

  .art::after {
    content: "";
    position: absolute;
    z-index: 2;
    inset: 0;
    background: linear-gradient(
      to bottom,
      transparent 45%,
      var(--background-mid)
    );
  }

  .dim {
    opacity: 0.5;
  }

  .body {
    --result-size: min(5rem, 16cqi);
    position: relative;
    z-index: 3;
    margin-top: -2.4rem;
    padding: 0 1.4rem 1.4rem;
  }

  h2 {
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 600;
    line-height: 1.3;
    color: var(--display-color);
  }

  .results {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: calc(var(--result-size) * 1.2);
    margin-top: 0.75rem;
  }

  .arcana {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    font-family: var(--font-display);
    font-size: var(--text-base);
    font-weight: 600;
    line-height: 1.4;
    color: var(--foreground-mid);
  }

  .count {
    font-size: max(1.125rem, calc(var(--result-size) * 0.44));
    line-height: 1.1;
    white-space: nowrap;
    color: var(--display-color);
  }

  .of {
    color: color-mix(in srgb, var(--display-color) 78%, transparent);
  }

  a {
    position: absolute;
    top: -0.3rem;
    right: 1.4rem;
    backdrop-filter: blur(8px);
  }

  .when,
  .note {
    font-size: var(--text-base);
    line-height: 1.5;
    color: var(--foreground-mid);
  }

  .when {
    margin-top: 0.5rem;
    font-weight: 500;
    color: var(--foreground-color);
  }

  /* One column: the art moves to the right of the text. */
  @media (max-width: 899px) {
    .card:not(.blank) .art {
      position: absolute;
      inset: 0 0 0 auto;
      width: min(68%, 22rem);
      height: 100%;
      aspect-ratio: auto;
    }

    .card:not(.blank) .art::after {
      background:
        linear-gradient(
          to right,
          var(--background-mid) 12%,
          color-mix(in srgb, var(--background-mid) 72%, transparent) 48%,
          transparent 84%
        ),
        linear-gradient(
          to top,
          color-mix(in srgb, var(--background-mid) 85%, transparent),
          transparent 45%
        );
    }

    .card:not(.blank) .body {
      --result-size: 2.75rem;
      margin-top: 0;
      padding: 1.6rem 1rem 1rem;
    }

    .results {
      justify-content: flex-start;
      gap: 1rem;
      margin-top: 0.25rem;
    }

    .foot {
      display: flex;
      align-items: center;
      gap: 0.6rem;
    }

    a {
      position: static;
      flex: none;
      margin-left: auto;
    }

    .blank .art {
      aspect-ratio: 2.6;
    }

    .blank .body {
      padding-bottom: 0.8rem;
    }
  }
</style>

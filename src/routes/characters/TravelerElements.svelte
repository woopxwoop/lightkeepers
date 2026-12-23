<script lang="ts">
  /**
   * Which element the Traveler is. Constellation and talents are kept per
   * element, so the editor below changes only the one picked here.
   */
  import { elementColor } from "#lib/characters/element-colors.js";
  import type { RosterProgress } from "#lib/definitions.js";
  import { DEFAULT_ROSTER_PROGRESS } from "#lib/roster/roster-progress.js";
  import { switchTravelerElement } from "#lib/roster/traveler-elements.js";
  import { getElementIcon, TRAVELER_GUIDE_ELEMENTS } from "#lib/utils.js";

  let {
    progress,
    onChange,
  }: {
    progress: RosterProgress | null;
    onChange: (next: RosterProgress) => void;
  } = $props();
</script>

<section class="elements" aria-labelledby="traveler-element">
  <h4 id="traveler-element" class="elements-title">Element</h4>
  <div class="elements-row">
    {#each TRAVELER_GUIDE_ELEMENTS as element (element)}
      {@const selected = progress?.element === element}
      <button
        type="button"
        class="element"
        class:selected
        aria-pressed={selected}
        aria-label={element}
        title={element}
        style:--element-color={elementColor(element)}
        style:--element-icon="url('{getElementIcon(element)}')"
        onclick={() => {
          if (selected) return;
          onChange(
            switchTravelerElement(progress ?? DEFAULT_ROSTER_PROGRESS, element),
          );
        }}
      >
        <span class="element-icon" aria-hidden="true"></span>
      </button>
    {/each}
  </div>
  <p class="elements-note">
    {progress && !progress.element
      ? "Pick the element these constellations and talents belong to."
      : "Each element keeps its own constellations and talents."}
  </p>
</section>

<style>
  .elements {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .elements-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .elements-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .element {
    display: grid;
    place-items: center;
    width: 2.6rem;
    height: 2.6rem;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-pill);
    background: var(--control-fill);
    opacity: 0.6;
    cursor: pointer;
    transition: var(--control-transition);
  }

  .element:hover {
    background: var(--control-fill-hover);
    opacity: 1;
  }

  .element.selected {
    border-color: var(--element-color);
    background: color-mix(in srgb, var(--element-color) 22%, transparent);
    opacity: 1;
  }

  .element:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  .element-icon {
    width: 1.4rem;
    height: 1.4rem;
    background: var(--element-color);
    mask: var(--element-icon) center / contain no-repeat;
  }

  .elements-note {
    margin: 0;
    color: var(--foreground-mid);
    font-size: var(--text-sm);
  }
</style>

<script lang="ts">
  /** The patch note popup's clips, one at a time. */
  import type { PlayableClip } from "#lib/patch-notes/patch-notes.js";
  import Button from "#lib/ui/components/Button.svelte";
  import PatchClip from "#lib/ui/components/PatchClip.svelte";
  import IconChevronDown from "#lib/ui/icons/IconChevronDown.svelte";

  let {
    clips,
    href,
    ondone,
  }: { clips: PlayableClip[]; href: string; ondone: () => void } = $props();

  let step = $state(0);

  function go(to: number) {
    step = Math.max(0, Math.min(clips.length - 1, to));
  }
</script>

{#snippet arrow(by: -1 | 1, label: string)}
  <!-- Not `disabled` at the ends: that would drop the keyboard's focus. -->
  <button
    type="button"
    class="arrow"
    class:next={by === 1}
    aria-label={label}
    aria-disabled={!clips[step + by]}
    onclick={() => go(step + by)}
  >
    <IconChevronDown size={20} />
  </button>
{/snippet}

<div class="media">
  {#each clips as clip, i (clip.name)}
    <div
      class="layer"
      class:before={i < step}
      class:after={i > step}
      inert={i !== step}
    >
      <PatchClip {clip} active={i === step} />
    </div>
  {/each}
</div>
<div class="body">
  <div class="texts" aria-live="polite">
    {#each clips as clip, i (clip.name)}
      <div
        class="layer"
        class:before={i < step}
        class:after={i > step}
        inert={i !== step}
      >
        <h2>{clip.title}</h2>
        <p>
          {#if clip.phoneText}
            <span class="on-wide">{clip.text}</span>
            <span class="on-phone">{clip.phoneText}</span>
          {:else}
            {clip.text}
          {/if}
          <a {href} onclick={ondone}>Read note</a>
        </p>
      </div>
    {/each}
  </div>
  <div class="foot">
    {#if clips.length > 1}
      <div class="steps">
        {@render arrow(-1, "Previous")}
        {#each clips as clip, i (clip.name)}
          <button
            type="button"
            class="dot"
            aria-label={clip.title}
            aria-current={i === step ? "step" : undefined}
            onclick={() => go(i)}
          ></button>
        {/each}
        {@render arrow(1, "Next")}
      </div>
    {/if}
    <Button variant="primary" class="popup-ack" onclick={ondone}>Got it</Button>
  </div>
</div>

<style>
  .media,
  .texts {
    display: grid;
    overflow: hidden;
  }

  .media {
    flex-shrink: 0;
    border-bottom: var(--border-width) solid
      color-mix(in srgb, var(--foreground-color) 8%, transparent);
  }

  /* Every step shares one cell, so the panel keeps its height. */
  .layer {
    grid-area: 1 / 1;
    transition:
      opacity 340ms ease,
      transform 420ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .before,
  .after {
    opacity: 0;
    transform: translateX(28px);
  }

  .before {
    transform: translateX(-28px);
  }

  .body {
    padding: 1.25rem 1.5rem 1.4rem;
  }

  .texts {
    /* Room for the link's focus ring. */
    margin: -3px;
    padding: 3px;
  }

  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.25rem;
    font-weight: 600;
    line-height: 1.3;
    color: var(--display-color);
  }

  p {
    margin: 0.375rem 0 0;
    font-size: 0.875rem;
    line-height: 1.55;
    color: var(--foreground-mid);
  }

  a {
    color: var(--foreground-color);
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .on-phone {
    display: none;
  }

  .foot {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    margin-top: 1.125rem;
  }

  .steps {
    display: flex;
    align-items: center;
    margin-left: -0.6rem;
    margin-right: auto;
  }

  .arrow,
  .dot {
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: var(--radius-pill);
    background: transparent;
    color: var(--foreground-color);
    cursor: pointer;
  }

  .arrow {
    width: 2.25rem;
    height: 2.25rem;
    transition: opacity 200ms;
  }

  .arrow :global(svg) {
    transform: rotate(90deg);
  }

  .arrow.next :global(svg) {
    transform: rotate(-90deg);
  }

  .arrow:hover {
    background: var(--surface-quiet);
  }

  .arrow[aria-disabled="true"] {
    opacity: 0.3;
    background: transparent;
    cursor: default;
  }

  .dot {
    width: 1.125rem;
    height: 1.75rem;
    transition: width 320ms cubic-bezier(0.3, 0.7, 0.2, 1);
  }

  .dot::before {
    content: "";
    width: 7px;
    height: 7px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--foreground-color) 32%, transparent);
    transition:
      width 320ms cubic-bezier(0.3, 0.7, 0.2, 1),
      background 320ms;
  }

  .dot[aria-current] {
    width: 1.875rem;
  }

  .dot[aria-current]::before {
    width: 20px;
    background: var(--foreground-color);
  }

  @media (max-width: 640px) {
    .body {
      padding: 1.125rem;
    }

    .on-wide {
      display: none;
    }

    .on-phone {
      display: inline;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .layer,
    .dot,
    .dot::before {
      transition: none;
    }

    .before,
    .after {
      transform: none;
    }
  }
</style>

<script lang="ts">
  /**
   * The app's lighthouse backdrop. Switching it reads like the lamp itself:
   * turning on, a dim glow warms up to full; turning off, it dims fast and
   * then fades out. Page loads and the saved preference
   * never animate — only a change after the page has settled.
   */
  import { onMount } from "svelte";
  import { getSiteBackgroundUrl } from "#lib/utils.js";

  let {
    visible,
    /** Home uses a lighter overlay than inner pages. */
    home = false,
  }: { visible: boolean; home?: boolean } = $props();

  // Stay mounted once shown so switching off can animate (and switching back
  // on doesn't refetch). Never mounted at all if it starts off.
  let shown = $state(false);
  $effect.pre(() => {
    if (visible) shown = true;
  });

  // Applying the saved preference happens right after load; let that land
  // before any switch animates.
  let animate = $state(false);
  onMount(() => {
    const id = setTimeout(() => (animate = true), 400);
    return () => clearTimeout(id);
  });
</script>

{#if shown}
  <div
    class="lamp"
    class:lit={visible}
    class:animate
    aria-hidden="true"
  >
    <div
      class="lamp-image bg-cover bg-center bg-no-repeat"
      style="background-image: url('{getSiteBackgroundUrl()}')"
    ></div>
    <div
      class="lamp-overlay backdrop-blur-xs"
      class:home
    ></div>
  </div>
{/if}

<style>
  .lamp,
  .lamp-image,
  .lamp-overlay {
    position: fixed;
    inset: 0;
    z-index: -10;
    pointer-events: none;
  }

  /* Off: nothing to blur or paint. Without `animate` this is instant. */
  .lamp:not(.lit) {
    visibility: hidden;
  }

  .lamp.animate:not(.lit) {
    /* Hide only after the dim-out finishes. */
    transition: visibility 0s linear 900ms;
  }

  .lamp-overlay {
    background-color: color-mix(in oklab, black 80%, transparent);
    transition: background-color 0.5s ease-out;
  }

  .lamp-overlay.home {
    background-color: color-mix(in oklab, black 75%, transparent);
  }

  .lamp.animate.lit .lamp-image {
    animation: lamp-on 1200ms cubic-bezier(0.35, 0.1, 0.25, 1) both;
  }

  .lamp.animate:not(.lit) .lamp-image {
    animation: lamp-off 900ms cubic-bezier(0.55, 0, 0.75, 0.2) both;
  }

  /* The lamp warms up: a dim glow that swells to full brightness and colour. */
  @keyframes lamp-on {
    0% {
      opacity: 0;
      filter: brightness(0) saturate(0.4);
    }
    100% {
      opacity: 1;
      filter: brightness(1) saturate(1);
    }
  }

  /* Dims quickly, the last glow lingering before it goes dark. */
  @keyframes lamp-off {
    0% {
      opacity: 1;
      filter: brightness(1) saturate(1);
    }
    55% {
      opacity: 0.8;
      filter: brightness(0.3) saturate(0.6);
    }
    100% {
      opacity: 0;
      filter: brightness(0) saturate(0.4);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .lamp.animate.lit .lamp-image,
    .lamp.animate:not(.lit) .lamp-image {
      animation: none;
    }

    .lamp.animate:not(.lit) {
      transition: none;
    }
  }
</style>

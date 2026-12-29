<script lang="ts">
  /**
   * A patch note's clip: a still, with the video over it once it can play.
   * The video loads only while the clip is `active` and on screen, in the cut
   * for this screen. If it fails, the still simply stays.
   * With reduced motion the still shows the result, and Play runs it once.
   */
  import { MediaQuery } from "svelte/reactivity";
  import { prefersReducedMotion } from "svelte/motion";
  import type { PlayableClip } from "#lib/patch-notes/patch-notes.js";

  let { clip, active = true }: { clip: PlayableClip; active?: boolean } =
    $props();

  const phone = new MediaQuery("max-width: 640px");
  const video = $derived((phone.current ? clip.phone : clip.wide).video);

  let onScreen = $state(false);
  /** Shown once: keep the video, so coming back to it doesn't reload it. */
  let wanted = $state(false);
  let pressed = $state(false);
  /** The browser refused to start it by itself (low power mode, say). */
  let refused = $state(false);
  let ready = $state(false);
  let failed = $state(false);

  const reduced = $derived(prefersReducedMotion.current);
  const waits = $derived((reduced || refused) && !pressed);
  const playing = $derived(active && onScreen && !waits);

  $effect(() => {
    if (playing) wanted = true;
    if (!active) pressed = false;
  });

  function watchScreen(node: Element) {
    const observer = new IntersectionObserver(
      ([entry]) => (onScreen = !!entry?.isIntersecting),
      { threshold: 0.25 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }

  function run(node: HTMLVideoElement) {
    if (!playing) {
      node.pause();
      return;
    }
    node.muted = true;
    node.currentTime = 0;
    node.play().catch((err: unknown) => {
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        refused = true;
        pressed = false;
      }
    });
  }
</script>

<div class="clip" {@attach watchScreen}>
  <picture>
    <source
      media="(max-width: 640px) and (prefers-reduced-motion: reduce)"
      srcset={clip.phone.result}
    />
    <source media="(max-width: 640px)" srcset={clip.phone.still} />
    <source
      media="(prefers-reduced-motion: reduce)"
      srcset={clip.wide.result}
    />
    <img src={clip.wide.still} alt={clip.title} loading="lazy" />
  </picture>
  {#if wanted && !failed}
    {#key video}
      <video
        class:ready={ready && !waits}
        src={video}
        muted
        playsinline
        loop={!reduced}
        preload="auto"
        aria-hidden="true"
        tabindex="-1"
        onloadstart={() => (ready = false)}
        onloadeddata={() => (ready = true)}
        onended={() => (pressed = false)}
        onerror={() => (failed = true)}
        {@attach run}
      ></video>
    {/key}
  {/if}
  {#if waits && !failed}
    <button
      type="button"
      class="play"
      aria-label={`Play ${clip.title}`}
      onclick={() => (pressed = true)}
    >
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
        <path d="M8 5l12 7-12 7z" fill="currentColor" />
      </svg>
    </button>
  {/if}
</div>

<style>
  .clip {
    position: relative;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    background: var(--background-color);
  }

  img,
  video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  video {
    opacity: 0;
  }

  video.ready {
    opacity: 1;
  }

  .play {
    position: absolute;
    inset: 0;
    margin: auto;
    display: grid;
    place-items: center;
    width: 3.75rem;
    height: 3.75rem;
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--foreground-color);
    color: var(--background-color);
    cursor: pointer;
  }

  @media (max-width: 640px) {
    .clip {
      aspect-ratio: 4 / 3;
    }
  }
</style>

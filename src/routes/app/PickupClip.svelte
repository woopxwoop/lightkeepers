<script lang="ts">
  /**
   * The app's pickup card, silent and looping. The picture is the clip's first
   * frame, so the video takes over without a jump. It loads only once it's on
   * screen. With reduced motion or data saving the picture stays until Play is
   * pressed. If the video fails, it stays too.
   */
  import { MediaQuery } from "svelte/reactivity";

  const calm = new MediaQuery("prefers-reduced-motion: reduce");

  let mounted = $state(false);
  let onScreen = $state(false);
  let savesData = $state(false);
  /** The browser refused to start it by itself (low power mode, say). */
  let refused = $state(false);
  /** What the button was last pressed for. */
  let choice = $state<"play" | "pause" | null>(null);
  /** Shown once: keep the video, so coming back to it doesn't reload it. */
  let wanted = $state(false);
  let ready = $state(false);
  let failed = $state(false);

  const runs = $derived(
    choice ? choice === "play" : !calm.current && !savesData && !refused,
  );
  const playing = $derived(onScreen && runs);

  $effect(() => {
    if (playing) wanted = true;
  });

  function watch(node: Element) {
    const { connection } = navigator as Navigator & {
      connection?: { saveData?: boolean };
    };
    savesData = connection?.saveData === true;
    mounted = true;
    const observer = new IntersectionObserver(
      (entries) => (onScreen = !!entries.at(-1)?.isIntersecting),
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
    // Browsers only start a video by themselves when this is set.
    node.muted = true;
    node.play().catch((err: unknown) => {
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        refused = true;
        choice = null;
      }
    });
  }
</script>

<div class="clip" {@attach watch}>
  <img
    src="/desktop-app/pickup.webp"
    width="1280"
    height="720"
    loading="lazy"
    alt="The app's pickup card over the game: Qingxin reached, 168 of 168"
  />
  {#if wanted && !failed}
    <video
      class:ready
      src="/desktop-app/pickup.mp4"
      muted
      playsinline
      loop
      preload="auto"
      aria-hidden="true"
      tabindex="-1"
      onplaying={() => (ready = true)}
      onerror={() => (failed = true)}
      {@attach run}
    ></video>
  {/if}
  {#if mounted && !failed}
    <button
      type="button"
      aria-label={runs ? "Pause video" : "Play video"}
      onclick={() => (choice = runs ? "pause" : "play")}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          d={runs ? "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" : "M8 5l12 7-12 7z"}
          fill="currentColor"
        />
      </svg>
    </button>
  {/if}
</div>

<style>
  .clip {
    position: relative;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: var(--radius-lg);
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

  button {
    position: absolute;
    right: 0.75rem;
    bottom: 0.75rem;
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: var(--radius-pill);
    background: rgb(58 58 64 / 0.9);
    color: var(--foreground-color);
    transition: var(--control-transition);
  }

  button:hover {
    background: rgb(78 78 86 / 0.95);
  }
</style>

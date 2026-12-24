<script lang="ts">
  /** A round portrait, or a server's letters when there's no roster yet. */
  let {
    portrait = null,
    letters,
    size,
    ring = false,
  }: {
    portrait?: string | null;
    letters: string;
    size: string;
    ring?: boolean;
  } = $props();
</script>

<span class="avatar" class:ring style:--size={size} aria-hidden="true">
  {#if portrait}<img src={portrait} alt="" />{:else}{letters}{/if}
</span>

<style>
  .avatar {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: var(--size);
    height: var(--size);
    border-radius: var(--radius-pill);
    background: #2c2c32;
    color: var(--foreground-color);
    font-family: var(--font-display);
    font-size: calc(var(--size) * 0.34);
    font-weight: 600;
    overflow: hidden;
  }

  .ring {
    box-shadow:
      0 0 0 2px var(--background-mid),
      0 0 0 3.5px var(--foreground-color);
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>

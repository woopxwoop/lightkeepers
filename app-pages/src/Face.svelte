<script lang="ts">
  import { fallback } from "./image.ts";

  let {
    icon,
    element,
    lazy = false,
  }: { icon: string; element: string | null; lazy?: boolean } = $props();
</script>

<span class="face" data-element={element}>
  <img src={icon} alt="" draggable="false" loading={lazy ? "lazy" : "eager"} onerror={fallback} />
</span>

<style>
  .face {
    display: block;
    aspect-ratio: 1;
    border-radius: 1rem;
    overflow: hidden;
    background: rgb(var(--tint, 255 255 255) / var(--strength, 0.17));
    transition: background 0.18s ease;
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
</style>

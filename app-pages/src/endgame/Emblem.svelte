<script lang="ts">
  /**
   * An element's icon in its color. The CDN's icon is black and may not be used
   * as a mask here, so what shows is its colored shadow.
   */
  let { element }: { element: string } = $props();
</script>

<span role="img" aria-label={element} title={element} data-element={element}>
  <img src="https://api.lightkeepers.moe/genshin/ui/{element.toLowerCase()}.webp" alt="" draggable="false" />
</span>

<style>
  span {
    display: block;
    flex: none;
    width: var(--emblem, 1.2857rem);
    height: var(--emblem, 1.2857rem);
    overflow: hidden;
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    transform: translateX(-100%);
    filter: drop-shadow(var(--emblem, 1.2857rem) 0 0 rgb(var(--tint)));
  }
</style>

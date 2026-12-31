<script lang="ts">
  /** A season's picture: Stygian's three bosses together, or one wide one. */
  import { assetUrl } from "#lib/asset-urls.js";

  let {
    art,
    clear = false,
  }: {
    art: string[];
    /** On the page itself, with no panel behind it. */
    clear?: boolean;
  } = $props();

  let failed = $state<string[]>([]);
</script>

<span class="art" class:bosses={art.length > 1} class:clear aria-hidden="true">
  {#each art as icon (icon)}
    {#if !failed.includes(icon)}
      <img
        src={assetUrl(icon)}
        alt=""
        decoding="async"
        onerror={() => failed.push(icon)}
      />
    {/if}
  {/each}
</span>

<style>
  .art {
    container-type: size;
    position: absolute;
    inset: 0;
    display: block;
    overflow: hidden;
    /* Also what shows when a picture is missing. */
    background: #1c1b2b;
  }

  .clear {
    background: none;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 50% 40%;
  }

  .bosses img {
    position: absolute;
    top: -5%;
    left: -6.5%;
    width: 57%;
    height: auto;
    aspect-ratio: 1;
  }

  .bosses img:nth-child(2) {
    z-index: 1;
    top: -8%;
    left: 21.5%;
  }

  .bosses img:nth-child(3) {
    left: 49.5%;
  }

  /* Beside the text on a phone: closer together, so they fill the height. */
  @container (max-aspect-ratio: 7 / 4) {
    .bosses img {
      top: -2%;
      left: -12%;
      width: 65%;
    }

    .bosses img:nth-child(2) {
      top: -5%;
      left: 17.5%;
    }

    .bosses img:nth-child(3) {
      left: 47%;
    }
  }
</style>

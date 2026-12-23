<script lang="ts">
  /** A character's card, or their portrait when there is none, as on the site. */
  import { fallback } from "../image.ts";
  import { iconOf } from "../live.ts";
  import type { Person } from "./endgame.ts";

  let { person }: { person: Person } = $props();

  let noCard = $state(false);
</script>

<span class="portrait">
  {#if noCard}
    <img class="art" src={iconOf(person.art)} alt={person.name} draggable="false" onerror={fallback} />
  {:else}
    <img
      class="card"
      src={iconOf(person.card)}
      alt={person.name}
      draggable="false"
      onerror={() => (noCard = true)}
    />
  {/if}
</span>

<style>
  .portrait {
    display: block;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
  img {
    display: block;
    width: 100%;
  }
  .card {
    transform-origin: 50% 0%;
    transform: scale(1.2);
  }
  .art {
    transform-origin: 50% 15%;
    transform: scale(2);
  }
</style>

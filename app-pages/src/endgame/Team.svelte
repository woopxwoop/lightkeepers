<script lang="ts">
  import type { People } from "./endgame.ts";
  import Portrait from "./Portrait.svelte";

  let {
    members,
    missing,
    people,
    ringed = [],
  }: {
    members: string[];
    missing: string[];
    people: People;
    /** Who moved in when a choice changed this team. */
    ringed?: string[];
  } = $props();
</script>

<div class="team">
  {#each members as id, i (id)}
    <div class={["seat", { ringed: ringed.includes(id) }]} title={people[id]?.name} style:animation-delay="{i * 60}ms">
      <div class={["face", { dim: missing.includes(id) }]}>
        {#if people[id]}<Portrait person={people[id]} />{/if}
      </div>
      {#if missing.includes(id)}<span>missing</span>{/if}
    </div>
  {/each}
</div>

<style>
  .team {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 3px;
    perspective: 600px;
  }
  .seat {
    position: relative;
    overflow: hidden;
    border-radius: 0.5rem;
    background: var(--raised);
    aspect-ratio: 3 / 4;
    animation: flip-in 0.35s ease-out both;
  }
  .ringed::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: inset 0 0 0 2px var(--fg);
  }
  .face {
    position: absolute;
    inset: 0;
  }
  .dim {
    opacity: 0.3;
  }
  .seat > span {
    position: absolute;
    inset: auto 0 0;
    padding: 2px 0;
    text-align: center;
    font-size: 0.6429rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #d79a3e;
    background: rgb(8 8 10 / 0.75);
  }
  @keyframes flip-in {
    from {
      transform: rotateY(-90deg);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .seat {
      animation: none;
    }
  }
</style>

<script lang="ts">
  /** A reward's icon and amount; its name instead when the icon won't load. */
  import { assetUrl } from "#lib/asset-urls.js";
  import type { CodeReward } from "#lib/codes/redemption-codes.js";

  let { reward }: { reward: CodeReward } = $props();

  let missing = $state(false);
</script>

<li title={reward.name}>
  {#if missing}
    <span class="name">{reward.name}</span>
  {:else}
    <img
      src={assetUrl(reward.icon)}
      alt={reward.name}
      width="44"
      height="44"
      onerror={() => (missing = true)}
    />
  {/if}
  <span class="count">{reward.count.toLocaleString("en-US")}</span>
</li>

<style>
  li {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 2.75rem;
  }

  img {
    width: 2.75rem;
    height: 2.75rem;
    object-fit: contain;
  }

  .name {
    display: grid;
    place-items: center;
    max-width: 5.5rem;
    min-height: 2.75rem;
    padding: 0 0.25rem;
    color: var(--foreground-mid);
    font-size: var(--text-xs);
    line-height: 1.2;
    text-align: center;
  }

  .count {
    color: var(--foreground-color);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 500;
  }
</style>

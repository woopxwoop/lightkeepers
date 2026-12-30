<script lang="ts">
  /** A boss, and the team that beat it. */
  import { assetUrl } from "#lib/asset-urls.js";
  import type { Fight } from "#lib/boards/battle-fights.js";
  import FightTime from "./FightTime.svelte";
  import TeamFaces from "./TeamFaces.svelte";

  let {
    label,
    icon,
    fight,
    under = false,
  }: {
    label: string;
    icon: string | null;
    /** Null shows "No solo win". */
    fight: Fight | null;
    /** In the same column as its boss, which isn't repeated there. */
    under?: boolean;
  } = $props();

  let failed = $state(false);
</script>

<div class="fight" class:under class:bare={!icon || failed}>
  <span class="boss">
    {#if icon && !failed}
      <img
        src={assetUrl(icon)}
        alt=""
        loading="lazy"
        decoding="async"
        onerror={() => (failed = true)}
      />
    {/if}
  </span>
  <div class="body">
    <p class="top">
      <span class="label">
        <span class="name">{label}{fight?.difficulty ? " ·" : ""}</span>
        {#if fight?.difficulty}
          <span class="difficulty">{fight.difficulty}</span>
        {/if}
      </span>
      {#if fight}<FightTime {fight} />{/if}
    </p>
    {#if fight}
      <TeamFaces team={fight.team} />
    {:else}
      <p class="none">No solo win</p>
    {/if}
  </div>
</div>

<style>
  .fight {
    display: grid;
    grid-template-columns: 3.75rem minmax(0, 1fr);
    gap: 0.65rem;
    align-items: end;
  }

  .bare {
    grid-template-columns: minmax(0, 1fr);
  }

  .bare .boss {
    display: none;
  }

  .boss {
    display: block;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: var(--radius-md);
  }

  .boss img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .body {
    max-width: 16.2rem;
  }

  .top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.6rem;
    min-height: 1.4rem;
    margin-bottom: 0.2rem;
    font-size: var(--text-sm);
    line-height: 1.4;
  }

  .label {
    min-width: 0;
    color: var(--foreground-color);
  }

  .difficulty,
  .none {
    color: var(--foreground-mid);
  }

  .none {
    min-height: 2.6rem;
    font-size: var(--text-sm);
  }

  /* The boss's name stays for screen readers. */
  @container (min-width: 56rem) {
    .under .boss {
      visibility: hidden;
    }

    .under .label {
      position: relative;
    }

    .under .name {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>

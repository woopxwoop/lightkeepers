<script lang="ts">
  import { checked, kitOf, type Row, type Level, type Talent } from "../audit.ts";
  import { audits } from "../audit.svelte.ts";
  import { people } from "../people.svelte.ts";

  let {
    row,
    busy,
    cannotAdd,
    toggle,
    openBuilds,
  }: {
    row: Row;
    busy: boolean;
    cannotAdd: boolean;
    toggle: (id: string, ignored: boolean) => void;
    openBuilds: (id: string) => void;
  } = $props();
  let grade = $derived(checked(row) ? row : null);
  let kit = $derived(kitOf(row.id, people.state.data?.characters));
  let skills = $derived(kit ? people.builds.states[kit]?.data?.value?.skills : undefined);
  /** Only the Traveler needs the characters, to know their element. */
  let unknown = $derived(!kitOf(row.id, undefined));
  $effect(() => {
    if (!grade?.talents.length) return;
    if (kit) people.builds.want(kit);
    else if (unknown) people.wantAll();
  });

  function hide(event: Event) {
    (event.currentTarget as HTMLImageElement).hidden = true;
  }
</script>

{#snippet meter(label: string, value: Level | Talent, icon?: string | null)}
  {@const ascends = "cap" in value && value.cap !== value.targetCap && value.current === value.target}
  {@const now = "currentPct" in value ? value.currentPct : (100 * (ascends ? value.cap : value.current)) / 90}
  {@const to = "targetPct" in value ? value.targetPct : (100 * (ascends ? value.targetCap : value.target)) / 90}
  <div class="tile" class:met={value.reached}>
    <div class="line">
      {#if icon}<img src={icon} alt="" draggable="false" onerror={hide} />{/if}
      <span>{label}</span>
      <strong>
        {#if value.reached}
          <span aria-label="Target met" role="img">✓</span> {value.current}
        {:else if ascends && "cap" in value}
          {value.current}/{value.cap} → {value.target}/{value.targetCap}
        {:else}
          {value.current} → {value.target}
        {/if}
      </strong>
    </div>
    <div class="bar" aria-hidden="true">
      <div class="fill" style:width={value.reached ? "100%" : now + "%"}></div>
      {#if !value.reached}<div class="gap" style:width={to - now + "%"}></div>{/if}
    </div>
  </div>
{/snippet}

<section aria-label={row.name}>
  {#key row.id}
    {#if row.splash}
      <img
        class={["art", { portrait: row.splash.includes("UI_CoopImg_") }]}
        src={row.splash}
        alt=""
        draggable="false"
        onerror={hide}
      />
    {/if}
  {/key}
  <div class="shade"></div>
  <div class="content">
    <div class="intro">
      <div class="name">
        <h2>{row.name}</h2>
        {#if grade?.usage}<p>Used in {grade.usage} of Stygian clears</p>
        {:else if !grade}<p>Ignored</p>{/if}
      </div>
      <div class="actions">
        <button
          disabled={busy}
          data-ignore-toggle
          aria-label={`${grade ? "Ignore" : "Stop ignoring"} ${row.name}`}
          onclick={() => toggle(row.id, !!grade)}>{grade ? "Ignore" : "Stop ignoring"}</button
        >
        <button onclick={() => openBuilds(row.id)}>Open Builds</button>
        {#if grade?.planner === "add"}
          <button class="primary" disabled={cannotAdd} onclick={() => audits.save({ ids: [row.id] })}
            >Add to Goals</button
          >
        {:else if grade?.planner === "in_planner"}
          <span class="in">In Goals</span>
        {:else if grade?.planner === "full"}
          <span>Goals full</span>
        {/if}
      </div>
    </div>
    {#if grade}
      {#key grade.id}
        <div class="meters">
          {#if grade.level}{@render meter("Level", grade.level)}{/if}
          {#if grade.weapon}{@render meter("Weapon", grade.weapon, grade.weapon.icon)}{/if}
        </div>
        {#if grade.talents.length}
          <div class="meters talents">
            {#each grade.talents as talent (talent.kind)}
              {@render meter(talent.label, talent, skills?.[talent.kind])}
            {/each}
          </div>
        {/if}
      {/key}
    {/if}
  </div>
</section>

<style>
  section {
    min-width: 0;
    position: relative;
    overflow: hidden;
    border-radius: 1.1429rem;
    background: var(--surface-inset);
    container-type: size;
  }
  .art {
    position: absolute;
    width: max(151%, 239cqh);
    left: 66%;
    transform: translateX(-50%);
    top: -9%;
  }
  /* The Traveler has no wish art. The figure fills this one instead of its middle. */
  .art.portrait {
    transform: translateX(-50%) scale(0.55);
    transform-origin: 50% 0;
  }
  .shade {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      transparent 30%,
      color-mix(in srgb, var(--surface-inset) 85%, transparent) 65%,
      var(--surface-inset) 84%
    );
  }
  .content {
    position: relative;
    height: 100%;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 0.5714rem;
    padding: 1.1429rem;
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) transparent;
  }
  .intro {
    margin-top: auto;
    padding: 0 0.2857rem 0.4286rem;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 0.5714rem;
  }
  h2 {
    margin: 0;
    color: var(--display-color);
    font:
      600 1.8571rem/1.2 Plex,
      sans-serif;
  }
  p {
    margin-top: 0.1429rem;
    font-size: 0.9286rem;
    color: var(--foreground-mid);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5714rem;
    font-weight: 700;
  }
  .in {
    padding: 0 0.5rem;
    color: var(--gain-strong);
  }
  button {
    height: 2.7143rem;
    border-radius: 0.7143rem;
    padding: 0 1rem;
    font-size: 1rem;
    font-weight: 700;
    background: color-mix(in srgb, var(--surface-selected), var(--display-color) 7%);
  }
  button:hover:enabled {
    background: color-mix(in srgb, var(--surface-selected), var(--display-color) 16%);
  }
  .meters {
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    gap: 0.5714rem;
  }
  .tile {
    border-radius: 0.8571rem;
    padding: 1rem;
    background: color-mix(in srgb, var(--background-mid) 65%, transparent);
  }
  .line {
    min-height: 1.5714rem;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 0.4286rem;
    color: var(--foreground-quiet);
    font-weight: 600;
  }
  .line img {
    width: 1.5714rem;
    height: 1.5714rem;
    object-fit: contain;
  }
  strong {
    margin-left: auto;
    white-space: nowrap;
    color: var(--foreground-color);
    font:
      600 1.1429rem/1.25 Plex,
      sans-serif;
  }
  .bar {
    margin-top: 0.6429rem;
    height: 0.4286rem;
    display: flex;
    border-radius: 1rem;
    overflow: hidden;
    background: var(--control-fill-hover);
  }
  .fill {
    background: var(--display-color);
  }
  .gap {
    background: repeating-linear-gradient(90deg, var(--display-color) 0 3px, transparent 3px 6px);
    opacity: 0.62;
  }
  .met .fill {
    background: var(--gain-strong);
  }
  .met strong {
    color: var(--gain-strong);
  }
  @container (min-aspect-ratio: 7/5) {
    .art {
      left: 62%;
      width: 155%;
    }
  }
  @container (height < 25rem) {
    .art {
      left: 69%;
      top: -15%;
    }
    .shade {
      background:
        linear-gradient(90deg, var(--surface-inset) 12%, color-mix(in srgb, var(--surface-inset) 45%, transparent) 80%),
        linear-gradient(transparent 50%, color-mix(in srgb, var(--surface-inset) 50%, transparent));
    }
  }
  @container (width < 41rem) {
    button {
      font-size: 0.9286rem;
      padding: 0 0.5714rem;
    }
    .actions {
      gap: 0.3571rem;
    }
    .intro {
      gap: 0.3571rem;
    }
    .name {
      flex: 1 1 12.6429rem;
    }
    h2 {
      text-wrap: balance;
    }
    .tile {
      padding-inline: 0.7143rem;
    }
    .line {
      gap: 0.2857rem;
    }
  }
  @container (width < 34rem) {
    .tile {
      padding: 0.7143rem 0.5rem;
    }
    .line {
      font-size: 0.8571rem;
      gap: 0.1429rem;
      flex-wrap: wrap;
    }
    strong {
      font-size: 1rem;
    }
    .line img {
      width: 1.2857rem;
      height: 1.2857rem;
    }
    .content {
      padding: 0.7143rem;
    }
  }
  @container (width < 27rem) {
    .meters {
      grid-auto-flow: row;
    }
  }
</style>

<script lang="ts">
  /**
   * The site's build card (its `RosterBuildCard.svelte`), read-only. Everything
   * in it is sized in em, from the card's height.
   */
  import { leveled, type Builds, type Character, type Element, type Progress, type Stat } from "./characters.ts";
  import ConstellationFrame from "./ConstellationFrame.svelte";
  import { fallback } from "./image.ts";
  import { iconOf } from "./live.ts";
  import { cap } from "./planner.ts";
  import TalentFrame from "./TalentFrame.svelte";

  let {
    character,
    progress,
    element,
    known,
  }: {
    character: Character;
    progress: Progress;
    /** The Traveler's is the one chosen above the card. */
    element: Element | null;
    known: Builds | null | undefined;
  } = $props();

  const TALENTS = [
    ["Attack", "normal"],
    ["Skill", "skill"],
    ["Burst", "burst"],
  ] as const;
  const SLOTS = ["flower", "plume", "sands", "goblet", "circlet"];
  const STAR = "\u{E938}";

  let { level, ascension, weapon, sets, stats, artifacts } = $derived(progress);
  let own = $derived(leveled(progress, element));
  let pieces = $derived(
    SLOTS.map((slot) => ({ slot, piece: artifacts.find((worn) => worn.slot === slot) })),
  );
  let art = $derived([character.splash, character.art].filter((url) => url !== null));
  let artFailed = $state(0);
</script>

{#snippet picture({ name, icon }: Stat)}
  {#if icon}<img class="stat" src={icon} alt={name} title={name} draggable="false" onerror={fallback} />{/if}
{/snippet}

{#snippet stars(count: number)}
  <span class="stars" role="img" aria-label="{count} star">
    {#each { length: count }}<span aria-hidden="true">{STAR}</span>{/each}
  </span>
{/snippet}

<div class="stage">
  <article class="card" data-card={element} aria-label="{character.name}'s build">
    {#if art[artFailed]}
      <div class="art">
        <img
          class={{ plain: art[artFailed] === character.art }}
          src={art[artFailed]}
          alt=""
          draggable="false"
          onerror={() => artFailed++}
        />
      </div>
    {/if}

    <div class="left">
      <img class="shade" src="card-shade.svg" alt="" />
      <h2>{character.name}</h2>
      <p class="level">Lv. {level} / <span>{cap(ascension)}</span></p>
      {#if own}
        <div class="constellations" role="group" aria-label="Constellation {own.constellation}">
          {#if known}
            {#each known.constellations as { name, icon }, i (i)}
              <div class={["icon", { locked: i >= own.constellation }]} title="C{i + 1}: {name}">
                <ConstellationFrame locked={i >= own.constellation} />
                {#if icon}<img src={icon} alt="" draggable="false" onerror={fallback} />{/if}
              </div>
            {/each}
          {:else}
            <strong>C{own.constellation}</strong>
          {/if}
        </div>
        <div class="talents">
          {#each TALENTS as [name, slot] (slot)}
            <div class="icon" title={name}>
              <TalentFrame />
              {#if known?.skills[slot]}
                <img src={known.skills[slot]} alt={name} draggable="false" onerror={fallback} />
              {/if}
              <div class="rank"><span>{own.talents[slot]}</span></div>
            </div>
          {/each}
        </div>
      {:else}
        <p class="unset">{element} talents aren't set</p>
      {/if}
    </div>

    <div class="middle">
      {#if weapon}
        <div class="weapon">
          <figure>
            <img src={iconOf(weapon.icon)} alt="" draggable="false" onerror={fallback} />
            {@render stars(weapon.rarity)}
          </figure>
          <div class="caption">
            <div class="title">{weapon.name}</div>
            <div class="chips">
              {#each weapon.stats as stat (stat.name)}
                <span>{@render picture(stat)}{stat.text}</span>
              {/each}
            </div>
            <div class="sub">
              <span class="refine">R{weapon.refinement}</span>
              <span class="cap">Lv. {weapon.level} / {weapon.maxLevel}</span>
            </div>
          </div>
        </div>
      {:else}
        <p class="empty">No weapon equipped</p>
      {/if}
      <div class="table">
        {#each stats as stat (stat.name)}
          <div class="row">
            {@render picture(stat)}
            <span>{stat.name}</span>
            <span class="value">{stat.text}</span>
          </div>
        {/each}
        <div class="set">
          <div class="glyph">
            {#if sets[0]}<img src={iconOf(sets[0].icon)} alt="" draggable="false" onerror={fallback} />{/if}
          </div>
          <div class="names">
            {#each sets as { name, count } (name)}
              <div class="group"><span class="name">{name}</span><span class="count">{count}</span></div>
            {:else}
              <div class="group"><span class="name muted">No set bonus</span></div>
            {/each}
          </div>
        </div>
      </div>
    </div>

    <div class="right">
      {#each pieces as { slot, piece } (slot)}
        {#if piece}
          <div class="artifact" title={piece.set}>
            <img class="relic" src={iconOf(piece.icon)} alt={piece.set} draggable="false" onerror={fallback} />
            <div class="mainstat">
              <div>{@render picture(piece.main)}</div>
              <div>{piece.main.text}</div>
              <div>{@render stars(piece.rarity)}<span class="plus">+{piece.level}</span></div>
            </div>
            <div class="substats">
              {#each piece.substats as stat, i (i)}
                <div>{@render picture(stat)}{stat.text}</div>
              {/each}
            </div>
          </div>
        {:else}
          <div class="artifact none">No {slot}</div>
        {/if}
      {/each}
    </div>
  </article>
</div>

<style>
  .stage {
    flex: 1;
    min-height: 0;
    min-width: 50rem;
    container-type: size;
    display: grid;
    place-items: center;
  }
  /* 12 by 5, as large as fits. One em is a thirtieth of its height. */
  .card {
    --shadow: 0 0.08em 0.1em rgb(0 0 0 / 0.4), 0 0.1em 0.3em rgb(0 0 0 / 0.4);
    position: relative;
    width: 72em;
    height: 30em;
    border-radius: 0.5em;
    overflow: hidden;
    background: url(/card-overlay.jpg) center / cover #94a0a7;
    background-blend-mode: overlay;
    font: 400 min(1.38888cqw, 3.33333cqh) / 1.5 ShinShin, sans-serif;
    color: #fff;
  }
  [data-card="Pyro"] {
    --ring: rgb(245 132 83);
    --talent: rgb(84 25 0);
    background-color: #ba8c83;
  }
  [data-card="Hydro"] {
    --ring: rgb(86 162 255);
    --talent: rgb(24 41 62);
    background-color: #84a1c6;
  }
  [data-card="Anemo"] {
    --ring: rgb(113 253 236);
    --talent: rgb(29 77 71);
    background-color: #52b0b1;
  }
  [data-card="Electro"] {
    --ring: rgb(255 161 255);
    --talent: rgb(52 18 59);
    background-color: #9876ad;
  }
  [data-card="Dendro"] {
    --ring: rgb(165 255 171);
    --talent: rgb(19 69 23);
    background-color: #2d8e34;
  }
  [data-card="Cryo"] {
    --ring: rgb(152 239 255);
    --talent: rgb(25 61 67);
    background-color: #46a8ba;
  }
  [data-card="Geo"] {
    --ring: rgb(255 198 74);
    --talent: rgb(74 58 24);
    background-color: #bb9f4b;
  }
  img {
    display: block;
  }
  p,
  h2,
  figure {
    margin: 0;
  }
  .stat {
    flex: none;
    width: 1em;
    height: 1em;
    object-fit: contain;
    /* The game's stat icons are black. */
    filter: brightness(0) invert(1);
    opacity: 0.7;
  }
  .stars span {
    display: inline-block;
    margin-left: -3%;
    font-family: shicon;
    font-size: 70%;
    color: rgb(255 204 50);
    text-shadow:
      0 1px 1px #000,
      0 1px 3px rgb(0 0 0 / 0.5);
  }

  .art {
    position: absolute;
    inset: 0 auto 0 0;
    width: 39%;
    overflow: hidden;
    mask-image: linear-gradient(90deg, #000 50%, rgb(0 0 0 / 0.55) 72%, transparent);
  }
  .art img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center top;
  }
  .art .plain {
    object-position: center 18%;
  }

  .left {
    position: absolute;
    inset: 0 auto 0 0;
    width: 27.4em;
    padding: 1.4em;
    display: flex;
    flex-direction: column;
    text-shadow:
      0 0.08em 0.1em #000,
      0 0.1em 0.3em rgb(0 0 0 / 0.4);
  }
  .left > :not(.shade, .talents) {
    position: relative;
  }
  .shade {
    position: absolute;
    top: 0;
    left: 0;
    height: 100%;
    opacity: 0.4;
  }
  h2 {
    font: 600 130%/1.5 ShinShin, sans-serif;
  }
  .level span {
    opacity: 0.6;
  }
  .constellations {
    align-self: flex-start;
    margin-top: auto;
    font-size: 1.12em;
    color: var(--ring, #fff);
  }
  .constellations .icon {
    position: relative;
    margin: -0.2em 0 -0.2em -0.6em;
  }
  .constellations :global(svg) {
    display: block;
    width: 3em;
    height: 3em;
    stroke: none;
  }
  .constellations img {
    position: absolute;
    top: 0.72em;
    left: 0.7em;
    width: 1.6em;
  }
  .locked img {
    opacity: 0.4;
  }
  .unset {
    margin-top: auto;
    opacity: 0.8;
  }
  .talents {
    position: absolute;
    right: 5%;
    bottom: 6%;
  }
  .talents .icon {
    position: relative;
    margin-top: 0.3em;
  }
  .talents :global(svg) {
    display: block;
    width: 3.6em;
    height: 3.6em;
    stroke: none;
    color: var(--talent, #000);
    opacity: 0.8;
  }
  .talents img {
    position: absolute;
    top: 0.55em;
    left: 0.55em;
    width: 2.5em;
  }
  .rank {
    position: absolute;
    bottom: -0.1em;
    width: 100%;
    text-align: center;
  }
  .rank span {
    display: inline-block;
    padding: 0.3em 0.5em;
    border-radius: 1.4em;
    background: rgb(50 50 50 / 0.7);
    font-size: 0.8em;
    line-height: 1;
    text-shadow: none;
  }

  .middle {
    position: absolute;
    inset: 0 23.1em 0 auto;
    width: 21.5em;
    padding: 1.4em 0.7em 0.7em;
    display: flex;
    flex-direction: column;
  }
  .weapon {
    display: flex;
    align-items: flex-start;
  }
  figure {
    position: relative;
    flex: none;
    width: 27%;
    min-height: 5.5em;
    line-height: 0;
  }
  figure img {
    width: 100%;
  }
  figure .stars {
    position: absolute;
    top: 97%;
    width: 100%;
    font-size: 130%;
    text-align: center;
  }
  .caption {
    flex: 1;
    align-self: center;
    min-width: 0;
    padding: 0 5%;
  }
  .title {
    font-size: 108%;
    line-height: 1.3;
    text-shadow: var(--shadow);
  }
  .chips {
    display: flex;
    gap: 0.5em;
    padding: 3% 0 2%;
    font-size: 0.85em;
    line-height: 1;
  }
  .chips span {
    display: flex;
    align-items: center;
    gap: 0.25em;
    padding: 0.25em 0.45em;
    border-radius: 0.2em;
    background: rgb(255 255 255 / 0.15);
  }
  .sub {
    display: flex;
    align-items: center;
    gap: 0.35em;
    margin-top: 0.25em;
    line-height: 1;
  }
  .sub span {
    padding: 0.2em 0.4em;
    border-radius: 0.2em;
    background: rgb(0 0 0 / 0.5);
    white-space: nowrap;
  }
  .refine {
    color: wheat;
  }
  .cap {
    font-size: 0.9em;
  }
  .empty {
    font-size: 0.9em;
    opacity: 0.7;
  }
  .table {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 1.5em 3% 0 0;
    font-size: 0.9em;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 0.8em;
    padding: 0.15em 0;
    white-space: nowrap;
  }
  .value {
    margin-left: auto;
    opacity: 0.55;
    font-variant-numeric: tabular-nums;
  }
  .set {
    display: flex;
    padding-top: 0.5em;
    text-shadow: var(--shadow);
  }
  .glyph {
    flex: none;
    width: 2em;
    height: 2em;
    border-radius: 0.2em;
    background: rgb(0 0 0 / 0.14);
    font-size: 1.3em;
  }
  .glyph img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .names {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .group {
    display: flex;
    padding-left: 0.5em;
    font-size: 0.8em;
  }
  .name {
    flex: 1;
    min-width: 0;
    padding: 0 0.3em;
    overflow: hidden;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: rgb(144 238 144);
  }
  .muted {
    color: rgb(255 255 255 / 0.55);
  }
  .count {
    flex: none;
    width: 2em;
    margin-left: 0.5em;
    border-radius: 0.2em;
    background: rgb(0 0 0 / 0.14);
    text-align: center;
  }

  .right {
    position: absolute;
    inset: 0 0 0 auto;
    width: 23.1em;
    padding: 0.7em;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 0.35em;
  }
  .artifact {
    position: relative;
    height: 18%;
    border-radius: 0.3em;
    background: rgb(0 0 0 / 0.31);
    overflow: hidden;
  }
  .artifact.none {
    display: grid;
    place-items: center;
    opacity: 0.4;
  }
  .relic {
    position: absolute;
    top: -38%;
    bottom: -2%;
    left: -10%;
    width: 40%;
    height: 140%;
    object-fit: contain;
    mask-image: linear-gradient(90deg, #000 45%, rgb(0 0 0 / 0.45) 72%, transparent);
  }
  .mainstat {
    position: absolute;
    width: 30%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    justify-content: center;
    line-height: 1.25;
  }
  .mainstat > :nth-child(2) {
    font-size: 1.2em;
    text-shadow: 0 0.07em 0.1em #000;
    font-variant-numeric: tabular-nums;
  }
  .mainstat > :nth-child(3) {
    line-height: 1;
    white-space: nowrap;
  }
  .plus {
    margin-left: 0.4em;
    padding: 0.15em 0.25em;
    border-radius: 0.2em;
    background: rgb(0 0 0 / 0.5);
    font-size: 60%;
    vertical-align: middle;
  }
  .substats {
    position: absolute;
    inset: 0.35em 0.35em 0.35em 34%;
    padding-left: 4%;
    border-left: 1px solid rgb(255 255 255 / 0.3);
    display: grid;
    grid: repeat(2, 1fr) / auto-flow 1fr;
    grid-auto-columns: 1fr;
    align-items: center;
    line-height: 1;
  }
  .substats div {
    display: flex;
    align-items: center;
    gap: 0.35em;
  }
</style>

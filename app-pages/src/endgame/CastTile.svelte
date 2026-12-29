<script lang="ts">
  import { fallback } from "../image.ts";
  import { iconOf } from "../live.ts";
  import Emblem from "./Emblem.svelte";
  import type { Person } from "./endgame.ts";

  let {
    person,
    tag,
    note,
    muted = false,
  }: {
    person: Person;
    /** Why they can join, when it isn't just that you own them. */
    tag?: string;
    note?: string;
    /** Can't join yet. */
    muted?: boolean;
  } = $props();
</script>

<div class="tile">
  <div class={["art", { muted }]} data-element={person.element}>
    <img src={iconOf(person.icon)} alt="" loading="lazy" draggable="false" onerror={fallback} />
    {#if person.element}<span class="element"><Emblem element={person.element} /></span>{/if}
    {#if tag}<span class="tag">{tag}</span>{/if}
  </div>
  <span class="name">{person.name}</span>
  {#if note}<small>{note}</small>{/if}
</div>

<style>
  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    min-width: 0;
    text-align: center;
  }
  .art {
    position: relative;
    width: 100%;
    aspect-ratio: 1;
    margin-bottom: 2px;
    overflow: hidden;
    border-radius: 0.5rem;
    background: rgb(var(--tint, 243 230 201) / 0.24);
  }
  .art img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .muted > img {
    filter: saturate(0.5) brightness(0.65);
  }
  .element {
    --emblem: 1.1429rem;
    position: absolute;
    top: 0.2857rem;
    left: 0.2857rem;
    filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.7));
  }
  .tag {
    position: absolute;
    right: 0;
    bottom: 0;
    padding: 2px 0.4286rem;
    border-top-left-radius: 0.5rem;
    font-size: 0.7857rem;
    font-weight: 600;
    background: rgb(8 8 10 / 0.88);
  }
  .name {
    max-width: 100%;
    font-size: 0.9286rem;
    font-weight: 500;
    line-height: 1.2;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  small {
    font-size: 0.7857rem;
    font-weight: 500;
    line-height: 1.15;
    color: var(--foreground-mid);
  }
</style>

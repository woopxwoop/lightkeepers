<script lang="ts">
  import {
    after,
    levelStops,
    levelText,
    summary,
    TALENTS,
    withLevel,
    withTalent,
    type Levels,
    type Stop,
  } from "./planner.ts";

  let {
    name,
    start,
    target,
    action,
    busy = false,
    onsave,
    oncancel,
  }: {
    name: string;
    start: Levels;
    target: Levels;
    action: string;
    /** Being saved. */
    busy?: boolean;
    onsave: (target: Levels) => void;
    oncancel: () => void;
  } = $props();

  // Edits a copy until it is saved.
  // svelte-ignore state_referenced_locally
  let draft = $state.raw(target);

  let stops = $derived(levelStops(start));
  const toLevel = (stop?: Stop) => stop && (() => (draft = withLevel(start, draft, stop)));
  const toTalent = (i: number, talent: number) => () =>
    (draft = withTalent(start, draft, i, talent));
  let rows = $derived([
    {
      label: "Level",
      from: levelText(start),
      to: levelText(draft),
      less: toLevel(stops.findLast((stop) => after(draft, stop))),
      more: toLevel(stops.find((stop) => after(stop, draft))),
    },
    ...start.talents.map((from, i) => {
      const to = draft.talents[i]!;
      return {
        label: TALENTS[i]!,
        from: String(from),
        to: String(to),
        less: to > from ? toTalent(i, to - 1) : undefined,
        more: to < 10 ? toTalent(i, to + 1) : undefined,
      };
    }),
  ]);
</script>

<form
  class="editor"
  aria-label="Goal for {name}"
  onsubmit={(event) => {
    event.preventDefault();
    onsave(draft);
  }}
>
  <div class="rows">
    {#each rows as { label, from, to, less, more } (label)}
      <div class="row" role="group" aria-label={label}>
        <span class="label">{label}</span>
        <span class="from">{from}</span>
        <span class="arrow" aria-hidden="true">→</span>
        <button
          type="button"
          aria-label="Lower {label}"
          disabled={!less}
          onclick={less}>−</button
        >
        <output class={{ raised: from !== to }}>{to}</output>
        <button
          type="button"
          aria-label="Raise {label}"
          disabled={!more}
          onclick={more}>+</button
        >
      </div>
    {/each}
  </div>
  <div class="actions">
    <button type="button" onclick={oncancel}>Cancel</button>
    <button class="save" disabled={busy || !summary(start, draft)}>{action}</button>
  </div>
</form>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .rows {
    display: grid;
    gap: 0.4286rem;
  }
  .row {
    display: grid;
    grid-template-columns: 1fr 3.7143rem 1.4286rem 2.5714rem 4.1429rem 2.5714rem;
    align-items: center;
    height: 3.4286rem;
    padding: 0 0.4286rem 0 1rem;
    border-radius: 0.7143rem;
    background: var(--control-fill);
  }
  .label {
    font-weight: 600;
  }
  .from {
    text-align: right;
    color: var(--foreground-quiet);
  }
  .arrow {
    text-align: center;
    color: var(--foreground-quiet);
  }
  output {
    text-align: center;
    font-size: 1.0714rem;
    font-weight: 700;
  }
  .raised {
    color: var(--gain-strong);
  }
  button {
    height: 2.5714rem;
    border-radius: 0.6429rem;
    background: var(--control-fill);
    font-size: 1rem;
    font-weight: 600;
  }
  .row button {
    padding: 0;
    font-size: 1.2857rem;
  }
  button:hover:enabled {
    background: var(--control-fill-hover);
  }
  button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .actions {
    display: flex;
    gap: 0.5714rem;
  }
  .actions button {
    flex: 1;
    height: 3rem;
  }
  .actions .save {
    flex: 2;
    background: var(--accent-1);
    color: var(--control-knob-on);
    font-weight: 700;
  }
  .actions .save:hover:enabled {
    background: color-mix(in srgb, var(--accent-1) 85%, white);
  }
</style>

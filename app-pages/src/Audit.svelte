<script lang="ts">
  import { tick } from "svelte";
  import { audits } from "./audit.svelte.ts";
  import { behind, checked, filters, selection, type Filter } from "./audit.ts";
  import AuditDetail from "./audit/AuditDetail.svelte";
  import { step } from "./characters.ts";
  import Face from "./Face.svelte";
  import { goals } from "./goals.svelte.ts";
  import { iconOf } from "./live.ts";

  let { openBuilds }: { openBuilds: (id: string) => void } = $props();
  const tabs = Object.keys(filters) as Filter[];
  let wanted = $state<Filter>("buildNext");
  let picked = $state<string>();
  let held = $state<string>();
  let list = $state<HTMLDivElement>();
  let { data, loading, failed } = $derived(audits.state);
  let filter = $derived(wanted === "ignored" && !data?.ignored.length ? "buildNext" : wanted);
  let rows = $derived(data?.[filter] ?? []);
  let selected = $derived(data && selection(data, filter, picked, held));
  let stop = $derived(
    Math.max(
      0,
      rows.findIndex((r) => r.id === selected?.id),
    ),
  );
  let addable = $derived(data?.buildNext.filter((row) => row.planner === "add").map((row) => row.id) ?? []);
  let busy = $derived(audits.saving || loading || goals.outdated || failed || goals.offline);
  /** Editing is off until a retry works, so its button stays even beside a failed save. */
  let stale = $derived(failed || goals.offline);
  let cannotAdd = $derived(busy || goals.busy || !goals.editable);
  let empty = $derived(filter === "onTrack" ? "No one is fully on track yet." : data?.emptyMessage);

  function pick(id?: string) {
    picked = id;
    held = undefined;
    audits.problem = "";
  }

  function choose(next: Filter) {
    wanted = next;
    pick();
    list?.scrollTo(0, 0);
  }

  function move(event: KeyboardEvent, at: number) {
    if (!list || event.altKey || event.ctrlKey || event.metaKey) return;
    const to = step(event.key, at, rows.length, 1);
    if (to === null) return;
    event.preventDefault();
    pick(rows[to]?.id);
    (list.children[to] as HTMLElement).focus();
  }

  async function toggle(id: string, ignored: boolean) {
    held = id;
    await audits.save({ id, ignored });
    if (wanted === "ignored" && !data?.ignored.length) wanted = "buildNext";
    await tick();
    if (held === id) document.querySelector<HTMLElement>("#audit [data-ignore-toggle]")?.focus();
  }

  function retry() {
    audits.problem = "";
    void audits.load();
    goals.refresh();
  }
</script>

<h1 class="sr-only">Build Audit</h1>
{#if !goals.connected || !data || !data.hasRoster}
  <div class="alone">
    {#if !goals.connected}
      <h2>Connect to Lightkeepers</h2>
    {:else if goals.outdated}
      <p>{goals.offlineMessage}</p>
    {:else if failed && !loading}
      <h2>Couldn't reach Lightkeepers</h2>
      <button class="primary" onclick={retry}>Try again</button>
    {:else if !data}
      <p role="status">Checking your characters against Builds targets…</p>
    {:else}
      <h2>Log in to Genshin</h2>
      <p>Your characters and levels show here after you enter the game.</p>
    {/if}
  </div>
{:else}
  <div class="workspace">
    <div class="queue">
      <div class="filters" role="group" aria-label="Show">
        {#each tabs as key}
          {#if key !== "ignored" || data.ignored.length}
            <button aria-pressed={filter === key} onclick={() => choose(key)}>
              {filters[key]} <span>{data[key].length}</span>
            </button>
          {/if}
        {/each}
      </div>
      <div class="list" role="region" aria-label={filters[filter]} bind:this={list}>
        {#each rows as row, i (row.id)}
          <button
            class="row"
            aria-pressed={row.id === selected?.id}
            tabindex={i === stop ? 0 : -1}
            onclick={() => pick(row.id)}
            onkeydown={(event) => move(event, i)}
          >
            {#if filter === "buildNext"}<span class="rank">{i + 1}</span>{/if}
            <span class="portrait"><Face icon={iconOf(row.icon)} element={row.element} lazy /></span>
            <span class="who"
              >{row.name}
              {#if filter === "buildNext" && checked(row)}
                <span>{behind(row)} below target</span>
              {/if}
            </span>
          </button>
        {:else}
          <p>{empty}</p>
        {/each}
        {#if filter === "buildNext"}
          {#if data.ungraded && rows.length}<p>{data.ungraded}</p>{/if}
          {#if data.skipped}<p>{data.skipped} without levels.</p>{/if}
        {/if}
      </div>
      {#if audits.problem}
        <p role="alert">{audits.problem}</p>
      {:else if stale || goals.outdated}
        <p role="status">{goals.offlineMessage}</p>
      {/if}
      {#if stale && !goals.outdated}<button disabled={loading} onclick={retry}>Try again</button>{/if}
      {#if filter === "buildNext" && rows.length}
        <button class="all" disabled={cannotAdd || !addable.length} onclick={() => audits.save({ ids: addable })}>
          {addable.length
            ? `Add ${addable.length} to Goals`
            : rows.some((row) => checked(row) && row.planner === "full")
              ? "Goals full"
              : "All in Goals"}
        </button>
      {/if}
    </div>
    {#if selected}
      <AuditDetail row={selected} {busy} {cannotAdd} {toggle} {openBuilds} />
    {:else}
      <div class="nothing">
        {#if data.onTrack.length && filter === "buildNext"}
          <button onclick={() => choose("onTrack")}>On track {data.onTrack.length}</button>
        {:else if data.buildNext.length}
          <button onclick={() => choose("buildNext")}>Build next {data.buildNext.length}</button>
        {:else if data.ignored.length}
          <button onclick={() => choose("ignored")}>Ignored {data.ignored.length}</button>
        {:else if data.skipped}
          <h2>Add your levels to audit your builds.</h2>
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .workspace {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: clamp(21rem, 34%, 24rem) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    gap: 1.1429rem;
    color: var(--foreground-color);
  }
  .alone,
  .nothing {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.8571rem;
    text-align: center;
  }
  .alone {
    margin: auto;
  }
  h2 {
    margin: 0;
    font:
      600 1.8571rem/1.2 Plex,
      sans-serif;
    color: var(--display-color);
  }
  p {
    padding: 0.4rem;
    color: var(--foreground-quiet);
  }
  [role="alert"] {
    color: var(--fix-strong);
  }
  button {
    flex: none;
    background: var(--control-fill-hover);
    height: 2.7143rem;
    border-radius: 0.7143rem;
    font-size: 1rem;
    font-weight: 700;
  }
  button:hover:enabled {
    background: var(--board-border-default);
  }
  .queue,
  .nothing {
    border-radius: 1.1429rem;
    background: var(--surface-inset);
  }
  .queue {
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 0.5714rem;
    padding: 0.7143rem;
    container-type: inline-size;
  }
  .filters {
    flex: none;
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: 1fr;
    gap: 0.2857rem;
    padding: 0.2857rem;
    border-radius: 0.8571rem;
    background: var(--control-fill);
  }
  .filters button {
    height: 2.1429rem;
    padding: 0;
    font-size: 0.9286rem;
    white-space: nowrap;
    background: none;
    border-radius: 0.6429rem;
  }
  .filters span {
    margin-left: 0.1429rem;
    opacity: 0.7;
  }
  .filters button[aria-pressed="true"] {
    color: var(--display-ink);
    background: var(--display-color);
  }
  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: none;
  }
  .list:hover,
  .list:focus-within {
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) transparent;
  }
  .row {
    width: 100%;
    height: auto;
    min-height: 3.8571rem;
    display: flex;
    align-items: center;
    text-align: left;
    gap: 0.7143rem;
    padding: 0.4286rem 0.5714rem;
    background: none;
    font-weight: 700;
  }
  .row + .row {
    margin-top: 0.1429rem;
  }
  .row:focus-visible {
    outline-offset: -2px;
  }
  .row:hover:enabled {
    background: var(--control-fill);
  }
  .row[aria-pressed="true"] {
    background: var(--control-fill-hover);
  }
  .rank {
    width: 1.1429rem;
    text-align: center;
    color: var(--foreground-quiet);
  }
  .portrait {
    flex: none;
    width: 3rem;
    border-radius: 0.7143rem;
    overflow: hidden;
    --strength: 0.32;
  }
  .who {
    min-width: 0;
    line-height: 1.36;
  }
  .who span {
    display: block;
    font-size: 0.9286rem;
    font-weight: 600;
    color: var(--foreground-quiet);
  }
  @container (width < 290px) {
    .filters button {
      font-size: 0.8571rem;
    }
  }
  @media (max-width: 820px) {
    .workspace {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(12rem, 1fr) minmax(18rem, 1.4fr);
      overflow: auto;
    }
  }
</style>

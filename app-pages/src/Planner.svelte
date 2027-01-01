<script lang="ts">
  import { onMount } from "svelte";
  import type { Chain } from "#lib/planner/crafting.js";
  import { CountMotion } from "#lib/ui/count-motion.svelte.js";
  import { crafted } from "./crafting.ts";
  import { dismiss } from "./escape.ts";
  import GoalEditor from "./GoalEditor.svelte";
  import GoalPicker from "./GoalPicker.svelte";
  import { goals, UNREACHED } from "./goals.svelte.ts";
  import {
    fromSite,
    iconOf,
    sections,
    today,
    toSite,
    type Choice,
    type Group,
    type Selection,
  } from "./live.ts";
  import { unfinished } from "./planner.ts";
  import PlannerView from "./PlannerView.svelte";
  import { clock } from "./reach.ts";
  import { tauri } from "./tauri.ts";

  let {
    groups,
    readAt,
    chains,
    uid,
  }: {
    /** Null until the inventory has been read. */
    groups: Group[] | null;
    /** When the counts were read, if that was in an earlier session. */
    readAt: number | null;
    /** What crafts into what, with how many the player holds. */
    chains: Chain[];
    uid: number | null;
  } = $props();

  const KEPT = "craft";
  let craft = $state(localStorage.getItem(KEPT) === "on");
  let crafting = $derived(craft && chains.length > 0);
  /** Only the switch starts it, so a pickup or another goal shows at once. */
  const motion = new CountMotion();

  let now = $state(Date.now());
  /** An editor names its goal, because the app takes a moment to show a new one. */
  let open = $state<{ goal: string } | "picker" | null>(null);
  let choices = $state.raw<Choice[] | null>(null);

  let { selection, editable } = $derived(goals);
  let shown = $derived(selection.scope === "goal" ? selection.goal : selection.scope);
  let one = $derived(goals.all.find(({ id }) => id === shown));
  let editing = $derived(open !== null && open !== "picker" && open.goal === shown);
  let list = $derived(sections(crafting ? crafted(groups ?? [], chains) : (groups ?? []), today(uid, now)));
  let rows = $derived(
    goals.all.map(({ icon, summary, ...goal }) => ({
      ...goal,
      element: null,
      icon: iconOf(icon),
      summary: summary ?? "",
    })),
  );
  let status = $derived.by(() => {
    const read = readAt
      ? `Last read ${new Date(readAt * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
      : "";
    return [read, goals.note].filter(Boolean).join(" / ");
  });

  /** An outdated app is refused, so trying again wouldn't help it. */
  let unreached = $derived(goals.offline && !goals.outdated);
  let bar = $derived(
    unreached && {
      title: UNREACHED,
      // A lost change says why, unless the title does.
      problem: goals.problem === `${UNREACHED}.` ? "" : goals.problem,
      note: goals.readAt ? `Goals from ${clock(goals.readAt, now)}` : "",
      busy: goals.refreshing,
      again: () => goals.refresh(),
    },
  );
  /** What there is without the site may be out of date or cleared, so an empty list says nothing. */
  let empty = $derived(
    list.length || goals.offline || goals.outdated ? "" : goals.note || "You have everything these goals need.",
  );

  let left = $derived(goals.note || !list.length ? undefined : unfinished(list));

  function show(what: string) {
    const next: Selection =
      what === "starred" || what === "all" ? { scope: what } : { scope: "goal", goal: what };
    open = null;
    goals.show(next);
  }

  function turn(on: boolean) {
    if (on === craft) return;
    craft = on;
    motion.start();
  }

  function setCraft(on: boolean) {
    turn(on);
    localStorage.setItem(KEPT, on ? "on" : "off");
  }

  function star(id: string) {
    const goal = goals.all.find((goal) => goal.id === id);
    if (goal) void goals.change({ edit: "star", id, starred: !goal.starred });
  }

  async function pick() {
    open = "picker";
    goals.problem = "";
    try {
      choices = await tauri.core.invoke<Choice[]>("goal_choices");
    } catch (error) {
      if (choices) return;
      open = null;
      goals.problem = String(error);
    }
  }

  /** Shows the goal there is already, or adds one and opens its target. */
  function add({ kind, item, name, icon }: Choice) {
    const existing = goals.of(kind, item);
    if (existing) return show(existing.id);
    const { id } = goals.add(kind, item, { name, icon });
    show(id);
    open = { goal: id };
  }

  // The app's window and the one over the game share this.
  function follow({ key, newValue }: StorageEvent) {
    if (key === KEPT) turn(newValue === "on");
  }

  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 60_000);
    return () => clearInterval(timer);
  });
</script>

<svelte:window onstorage={follow} />

{#if !goals.all.length && (goals.offline || goals.outdated)}
  <div class="alone">
    {#if unreached}
      <h1>{UNREACHED}</h1>
      <p>Check your internet connection, or try again in a minute.</p>
      <button class="primary" disabled={goals.refreshing} onclick={() => goals.refresh()}>Try again</button>
    {:else}
      <h1>{goals.offlineMessage}</h1>
    {/if}
  </div>
{:else}
<PlannerView
  {rows}
  {shown}
  sections={list}
  {status}
  {bar}
  {left}
  problem={goals.problem}
  {empty}
  {crafting}
  {motion}
  oncraft={list.length && chains.length ? setCraft : undefined}
  onshow={show}
  onstar={editable ? star : undefined}
  onadd={editable ? pick : undefined}
  actions={editable ? actions : undefined}
  editor={editable && editing && one?.start && one.target ? editor : false}
  picker={editable && open === "picker" ? picker : false}
/>
{/if}

{#snippet actions()}
  {#if one}
    {#if one.start && one.target}
      <button onclick={() => one && (open = { goal: one.id })}>Edit goal</button>
    {/if}
    <button onclick={() => one && goals.change({ edit: "remove", id: one.id })}>
      Remove
    </button>
  {/if}
{/snippet}

{#snippet editor()}
  {#if one?.start && one.target}
    {#key one.id}
      <div {@attach dismiss(() => (open = null))}>
        <GoalEditor
          name={one.name}
          start={fromSite(one.start)}
          target={fromSite(one.target)}
          action="Save"
          onsave={(target) => {
            void goals.change({ edit: "target", id: shown, target: toSite(target) });
            open = null;
          }}
          oncancel={() => (open = null)}
        />
      </div>
    {/key}
  {/if}
{/snippet}

{#snippet picker()}
  <GoalPicker
    {choices}
    chosen={(choice) => !!goals.of(choice.kind, choice.item)}
    onpick={add}
    oncancel={() => (open = null)}
  />
{/snippet}

<style>
  .alone {
    margin: auto;
    display: grid;
    justify-items: center;
    gap: 1rem;
    text-align: center;
  }
  h1 {
    font-size: 1.8571rem;
    color: var(--display-color);
  }
  .alone p {
    color: var(--foreground-quiet);
  }
  .alone button {
    height: 3.1429rem;
    margin-top: 0.4286rem;
    padding: 0 1.4286rem;
    border-radius: 0.7143rem;
    font-size: 1rem;
  }
  .alone button:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>

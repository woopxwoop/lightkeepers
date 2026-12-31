<script lang="ts">
  import { onMount } from "svelte";
  import { assetUrl } from "#lib/asset-urls.js";
  import { endsLabel, sortedCodes, updatedLabel } from "#lib/codes/codes-view.js";
  import { isStale, parseCodesFile, NO_CODES, type CodesFile } from "#lib/codes/redemption-codes.js";
  import IconArrowUpRight from "#lib/ui/icons/IconArrowUpRight.svelte";
  import IconCheck from "#lib/ui/icons/IconCheck.svelte";
  import IconCopy from "#lib/ui/icons/IconCopy.svelte";
  import IconX from "#lib/ui/icons/IconX.svelte";
  import { tauri } from "./tauri.ts";

  let { game, close }: { game: boolean; close: () => void } = $props();

  let now = $state(Date.now());
  let answer = $state.raw(load());
  let copied = $state("");
  let problem = $state("");
  let missing = $state<Record<string, boolean>>({});
  let timer: ReturnType<typeof setTimeout>;

  async function load() {
    const data = await tauri.core.invoke<CodesFile>("codes");
    now = Date.now();
    // Before the first publication the API returns NO_CODES, with no timestamp.
    if (data.format === 1 && data.updatedAt === null && Array.isArray(data.codes) && !data.codes.length)
      return NO_CODES;
    return parseCodesFile(data);
  }

  onMount(() => {
    const interval = setInterval(() => (now = Date.now()), 30_000);
    return () => {
      clearInterval(interval);
      clearTimeout(timer);
    };
  });

  async function copy(code: string) {
    clearTimeout(timer);
    problem = copied = "";
    try {
      await navigator.clipboard.writeText(code);
      copied = code;
      timer = setTimeout(() => (copied = ""), 1800);
    } catch {
      problem = "Couldn’t copy";
    }
  }

  async function redeem(code: string) {
    problem = "";
    try {
      await tauri.core.invoke("open_redeem", { code });
    } catch {
      problem = "Couldn’t open the browser";
    }
  }
</script>

{#snippet retry()}
  <div class="message" role="alert">
    Couldn’t load codes
    <button onclick={() => (answer = load())}>Try again</button>
  </div>
{/snippet}

<div class="sheet">
  <div class="heading">
    <h2 id="codes-title">Codes</h2>
    <button class="close" aria-label="Close Codes" onclick={close}><IconX /></button>
  </div>
  {#await answer}
    <div class="message" role="status">Loading codes…</div>
  {:then file}
    {@const codes = sortedCodes(file, now)}
    {#if isStale(file, now)}
      {@render retry()}
    {:else if !codes.length}
      <div class="message">No codes right now</div>
    {:else}
      <div class="list" role="list">
        {#each codes as entry (entry.codes.join())}
          <div class="row" class:single={entry.codes.length === 1} role="listitem">
            {#each entry.codes as code, i (code)}
              <div class="code">
                {#if i > 0}<span>or</span>{/if}
                {#if game}
                  <strong>{code}</strong>
                {:else}
                  <button class="text" aria-label="Copy {code}" title="Copy" onclick={() => copy(code)}>
                    <strong>{code}</strong>
                    {#if copied === code}<IconCheck class="check" />{:else}<IconCopy />{/if}
                  </button>
                {/if}
                {#if i === 0}
                  {#if entry.region === "asia"}<span>Asia only</span>{/if}
                  {#if entry.endsAt}<span>{endsLabel(entry.endsAt, now)}</span>{/if}
                {/if}
              </div>
              {#if game}
                <button class="action" aria-label="Copy {code}" onclick={() => copy(code)}>
                  {#if copied === code}<IconCheck class="check" /> Copied{:else}<IconCopy /> Copy{/if}
                </button>
              {:else}
                <button class="action" aria-label="Redeem {code}" onclick={() => redeem(code)}>
                  Redeem <IconArrowUpRight />
                </button>
              {/if}
            {/each}
            {#if entry.rewards}
              <div class="rewards">
                {#each entry.rewards as reward (reward.id)}
                  <span title={reward.name}>
                    {#if missing[reward.icon]}
                      {reward.name}
                    {:else}
                      <img src={assetUrl(reward.icon)} alt={reward.name} onerror={() => (missing[reward.icon] = true)} />
                    {/if}
                    {reward.count.toLocaleString("en-US")}
                  </span>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </div>
      <div role="status" class:sr-only={!problem}>{problem || (copied ? "Copied" : "")}</div>
      <div class="source">
        <span>Genshin Impact Wiki, CC BY-SA</span>
        {#if file.updatedAt}<span>{updatedLabel(file.updatedAt, now)}</span>{/if}
      </div>
    {/if}
  {:catch}
    {@render retry()}
  {/await}
</div>

<style>
  .sheet {
    display: flex;
    flex-direction: column;
    max-height: min(44rem, 100vh - 2rem);
    padding: 1.43rem 1.43rem 1.14rem;
    background: color-mix(in srgb, var(--foreground-color) 4%, var(--background-mid));
    color: var(--foreground-color);
  }
  .heading, .source {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
  }
  h2 { margin: 0; font: 600 1.43rem/2rem Plex, sans-serif; }
  button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .57rem;
    height: 2.71rem;
    min-width: 7.43rem;
    background: var(--control-fill-hover);
    font-size: 1rem;
    font-weight: 700;
    border-radius: .71rem;
  }
  button:hover { background: var(--surface-selected); }
  button:focus-visible { outline-offset: -2px; }
  button :global(svg) { width: 1.07rem; height: 1.07rem; flex: none; }
  .close, .text { min-width: 0; padding: 0; background: none; }
  .close { width: 2.57rem; height: 2.57rem; margin: -.285rem -.71rem -.285rem 0; color: var(--foreground-quiet); }
  .close :global(svg) { width: 1.29rem; height: 1.29rem; }
  .message {
    min-height: 8.14rem;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 1.14rem;
  }
  .list { min-height: 0; margin-top: .29rem; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--foreground-quiet) transparent; }
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: .43rem 1rem;
    align-items: center;
    padding: 1rem 0;
  }
  .row + .row, .source { border-top: 1px solid rgb(255 255 255 / 10%); }
  .single .action { grid-area: 1 / 2 / span 2; }
  .code, .rewards { display: flex; align-items: center; flex-wrap: wrap; gap: .25rem .85rem; }
  .code { color: var(--foreground-quiet); font-size: .93rem; min-height: 2rem; }
  .text { height: auto; color: inherit; }
  .text:hover { background: none; color: var(--foreground-color); }
  strong { color: var(--foreground-color); font: 600 1.29rem/2rem Plex, sans-serif; letter-spacing: .02em; overflow-wrap: anywhere; }
  button :global(.check) { color: var(--gain-strong); }
  .rewards { grid-column: 1; gap: .25rem .6rem; color: var(--foreground-mid); font: 600 .95rem Plex, sans-serif; }
  .rewards span { display: flex; align-items: center; gap: .29rem; overflow-wrap: anywhere; }
  .rewards img { width: 2.29rem; height: 2.29rem; object-fit: contain; }
  .source { padding-top: .71rem; color: var(--foreground-quiet); font-size: .86rem; flex-wrap: wrap; }
</style>

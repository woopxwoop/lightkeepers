<script lang="ts">
  /** Redemption codes that work now (ADR-0046): a dialog, or a phone sheet. */
  import { MediaQuery } from "svelte/reactivity";
  import { seeCodes } from "#lib/app/new-codes.js";
  import { loadRedemptionCodes } from "#lib/app/redemption-codes.js";
  import { codesOpen } from "#lib/codes/codes-open.js";
  import { sortedCodes, updatedLabel } from "#lib/codes/codes-view.js";
  import { isStale, type CodesFile } from "#lib/codes/redemption-codes.js";
  import Button from "#lib/ui/components/Button.svelte";
  import CodeRow from "#lib/ui/components/codes-sheet/CodeRow.svelte";
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";

  const WIKI_URL = "https://genshin-impact.fandom.com/wiki/Promotional_Code";

  const phone = new MediaQuery("max-width: 640px");

  let file = $state.raw<CodesFile | null>(null);
  let failed = $state(false);
  let now = $state(Date.now());
  /** Codes that were new when this opening loaded them. */
  let fresh = $state.raw<string[]>([]);

  const codes = $derived(file ? sortedCodes(file, now, fresh) : []);
  /** Nothing to trust: the checks stopped, or this load failed with no codes left to show. */
  const broken = $derived(
    file ? isStale(file, now) || (failed && codes.length === 0) : failed,
  );

  async function load() {
    failed = false;
    try {
      const loaded = await loadRedemptionCodes();
      // Closed before they showed: still new.
      if ($codesOpen) fresh = [...fresh, ...seeCodes(loaded, Date.now())];
      file = loaded;
    } catch (err) {
      console.error("Couldn't load codes:", err);
      // An earlier answer stays; it goes stale by itself.
      failed = true;
    }
    now = Date.now();
  }

  function retry() {
    file = null;
    void load();
  }

  // Fresh on every open; codes that end while it's open drop out.
  $effect(() => {
    if (!$codesOpen) return;
    now = Date.now();
    fresh = [];
    void load();
    const timer = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(timer);
  });
</script>

<ModalSheet
  open={$codesOpen}
  onclose={() => codesOpen.set(false)}
  labelledby="codes-title"
  closeOnNavigate
  size={phone.current ? "bottom" : "dialog"}
>
  {#snippet head()}
    <h2 id="codes-title" class="section-title">Codes</h2>
  {/snippet}

  {#if broken}
    <div class="message" role="alert">
      <p>Couldn’t load codes</p>
      <Button onclick={retry}>Try again</Button>
    </div>
  {:else if !file}
    <div role="status" aria-label="Loading codes">
      {#each { length: 3 }, i (i)}
        <div class="ghost" aria-hidden="true">
          <span></span><span></span><span></span>
        </div>
      {/each}
    </div>
  {:else}
    {#if codes.length > 0}
      <ul class="codes">
        {#each codes as code (code.codes.join())}
          <CodeRow
            {code}
            {now}
            fresh={code.codes.some((text) => fresh.includes(text))}
          />
        {/each}
      </ul>
    {:else}
      <div class="message"><p>No codes right now</p></div>
    {/if}
    <footer>
      <a
        class="text-link"
        href={WIKI_URL}
        target="_blank"
        rel="noopener noreferrer">Genshin Impact Wiki, CC BY-SA</a
      >
      {#if file.updatedAt}
        <span>{updatedLabel(file.updatedAt, now)}</span>
      {/if}
    </footer>
  {/if}
</ModalSheet>

<style>
  /* The list scrolls; the source line under it stays. */
  .codes {
    flex: 0 1 auto;
    min-height: 0;
    /* Room for a focus ring and the scrollbar. */
    margin: 0 0 0 -3px;
    padding: 0 0.6rem 0 3px;
    overflow-y: auto;
    list-style: none;
  }

  .message {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1rem;
    min-height: 12rem;
    color: var(--foreground-color);
  }

  .ghost {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.75rem;
    padding: 0.9rem 0;
  }

  .ghost span {
    width: 11rem;
    height: 1.25rem;
    border-radius: var(--radius-sm);
    background: var(--control-fill);
  }

  .ghost span:nth-child(2) {
    width: 6.5rem;
    height: var(--control-height);
    grid-row: span 2;
  }

  .ghost span:nth-child(3) {
    height: 2.75rem;
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.25rem 1rem;
    flex-shrink: 0;
    padding-top: 0.75rem;
    border-top: var(--border-width) solid rgb(255 255 255 / 0.1);
    color: var(--foreground-mid);
    font-size: var(--text-xs);
  }
</style>

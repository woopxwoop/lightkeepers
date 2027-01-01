<script lang="ts">
  /** One claim: its code (or codes, of which one works), rewards and end. */
  import { endsLabel, redeemUrl } from "#lib/codes/codes-view.js";
  import type { RedemptionCode } from "#lib/codes/redemption-codes.js";
  import IconArrowUpRight from "#lib/ui/icons/IconArrowUpRight.svelte";
  import CopyCode from "./CopyCode.svelte";
  import RewardItem from "./RewardItem.svelte";

  let {
    code,
    now,
    fresh,
  }: { code: RedemptionCode; now: number; fresh: boolean } = $props();

  const notes = $derived([
    ...(code.region === "asia" ? ["Asia only"] : []),
    ...(code.endsAt ? [endsLabel(code.endsAt, now)] : []),
  ]);
</script>

<li class:single={code.codes.length === 1}>
  {#each code.codes as text, i (text)}
    <div class="code">
      {#if i > 0}<span class="note">or</span>{/if}
      <CopyCode code={text} />
      {#if i === 0 && (fresh || notes.length > 0)}
        <span class="note ends">
          {#if fresh}<strong>New</strong>{notes.length > 0
              ? " · "
              : ""}{/if}{notes.join(" · ")}
        </span>
      {/if}
    </div>
    <a
      class="control"
      href={redeemUrl(text)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Redeem {text}"
    >
      Redeem
      <IconArrowUpRight size={15} />
    </a>
  {/each}
  {#if code.rewards}
    <ul>
      {#each code.rewards as reward (reward.id)}
        <RewardItem {reward} />
      {/each}
    </ul>
  {/if}
</li>

<style>
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0 0.75rem;
    padding: 0.4rem 0 0.7rem;
  }

  li + :global(li) {
    border-top: var(--border-width) solid rgb(255 255 255 / 0.1);
  }

  .code {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 0.6rem;
    /* CopyCode fits its text to this width. */
    container-type: inline-size;
  }

  .ends {
    flex-basis: 100%;
  }

  .control {
    min-height: 2.75rem;
  }

  .note {
    color: var(--foreground-mid);
    font-size: var(--text-sm);
  }

  strong {
    color: var(--foreground-color);
    font-weight: 700;
  }

  ul {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.35rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* Room beside the button: center it on the whole row. */
  @media (min-width: 641px) {
    .single .control {
      grid-area: 1 / 2 / span 2;
    }

    .single ul {
      grid-column: 1;
    }

    .ends {
      flex-basis: auto;
    }
  }
</style>

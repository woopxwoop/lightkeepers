<script lang="ts">
  import type { Snippet } from "svelte";
  import Tip from "./Tip.svelte";

  let { title, lines = [], children }: { title: string; lines?: string[]; children: Snippet } = $props();
  const id = $props.id();
  let row = $state<HTMLElement>();
  let open = $state(false);
  function hide() {
    open = false;
  }
</script>

<svelte:document onscrollcapture={hide} />
<span
  class="hint"
  role="group"
  bind:this={row}
  onmouseenter={() => (open = true)}
  onmouseleave={hide}
  onfocusin={(event) => (open = (event.target as Element).matches(":focus-visible"))}
  onfocusout={hide}
>
  {@render children()}
</span>
{#if open && row}
  <Tip {id} {row} {title} {lines} />
{/if}

<style>
  .hint {
    display: grid;
    min-width: 0;
  }
</style>

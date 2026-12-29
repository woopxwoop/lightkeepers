<script lang="ts">
  /** A tooltip beside `row`, above everything, so the scrolling panel can't cut it off. */
  let { row, title, lines, id }: { row: HTMLElement; title: string; lines: string[]; id: string } =
    $props();

  let left = $state(0);
  let top = $state(0);

  function place(tip: HTMLElement) {
    tip.showPopover();
    const at = row.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    const gap = height / 10;
    left = Math.max(gap, Math.min(at.right - width, innerWidth - width - gap));
    top = at.top - height - gap;
    if (top < gap) top = at.bottom + gap;
  }
</script>

<div {id} class="tip" role="tooltip" popover="manual" style:left="{left}px" style:top="{top}px" {@attach place}>
  <strong>{title}</strong>
  {#each lines as line, i (i)}<span>{line}</span>{/each}
</div>

<style>
  .tip {
    position: fixed;
    inset: auto;
    margin: 0;
    max-width: 24rem;
    padding: 0.5714rem 0.8571rem;
    border: 1px solid var(--board-border-subtle);
    border-radius: 0.6429rem;
    background: var(--surface-selected);
    color: var(--foreground-quiet);
    font-size: 0.9286rem;
    line-height: 1.45;
    pointer-events: none;
    box-shadow: 0 0.5714rem 1.7143rem rgb(0 0 0 / 0.5);
  }
  .tip:popover-open {
    display: grid;
  }
  strong {
    color: var(--foreground-color);
  }
</style>

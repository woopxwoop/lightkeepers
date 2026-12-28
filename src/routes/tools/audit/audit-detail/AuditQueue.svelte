<script lang="ts">
  /** The Build Audit's list: whoever the filter shows, with a note on who it can't. */
  import type { AuditRow } from "#lib/roster/audit-grades.js";
  import {
    AUDIT_FILTER_LABEL,
    auditRowTags,
    type AuditFilter,
    type AuditListItem,
  } from "#lib/roster/audit-view.js";
  import AuditQueueRow from "#lib/ui/components/AuditQueueRow.svelte";
  import InfoPopover from "#lib/ui/components/InfoPopover.svelte";
  import { importPath } from "#lib/ui/nav-links.js";

  let {
    filter,
    items,
    selectedId,
    emptyMessage,
    ungradedNote,
    skipped,
    rankOf,
    usageOf,
    arrowsSelect,
    onselect,
  }: {
    filter: AuditFilter;
    items: readonly AuditListItem[];
    selectedId: string | null;
    emptyMessage: string;
    ungradedNote: string | null;
    /** Characters without levels. */
    skipped: number;
    rankOf: (row: AuditRow) => number | null;
    usageOf: (row: AuditRow) => string | null;
    /** Off on phones, where a selection opens the sheet. */
    arrowsSelect: boolean;
    onselect: (nameId: string) => void;
  } = $props();

  /** ↑/↓ inside the list move the selection and focus with it. */
  function onListKeydown(event: KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (items.length === 0) return;
    event.preventDefault();
    const at = items.findIndex((item) => item.nameId === selectedId);
    const delta = event.key === "ArrowDown" ? 1 : -1;
    const next = items[Math.min(items.length - 1, Math.max(0, at + delta))];
    if (arrowsSelect) onselect(next.nameId);
    document.getElementById(`audit-row-${next.nameId}`)?.focus();
  }
</script>

<section class="queue" aria-labelledby="audit-list-title">
  <div class="queue-head">
    <h2 class="section-title" id="audit-list-title">
      {#if filter === "done" || filter === "ignored"}
        {AUDIT_FILTER_LABEL[filter]}
      {:else}
        <InfoPopover label={AUDIT_FILTER_LABEL[filter]} align="start">
          Ranked by Stygian usage.
        </InfoPopover>
      {/if}
    </h2>
    <span class="queue-count">{items.length}</span>
  </div>
  {#if items.length === 0}
    <p class="section-lede">{emptyMessage}</p>
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <ol class="queue-list" onkeydown={onListKeydown}>
      {#each items as { nameId, character, row } (nameId)}
        <AuditQueueRow
          {character}
          ignored={!row}
          tags={row ? auditRowTags(row) : []}
          rank={row && rankOf(row)}
          usage={row && usageOf(row)}
          selected={selectedId === nameId}
          onselect={() => onselect(nameId)}
        />
      {/each}
    </ol>
  {/if}
  <!-- An empty Build next already says it. -->
  {#if ungradedNote && filter !== "done" && filter !== "ignored" && (filter !== "next" || items.length > 0)}
    <p class="section-lede">{ungradedNote}</p>
  {/if}
  {#if skipped > 0 && filter !== "done" && filter !== "ignored"}
    <p class="section-lede">
      {skipped} without levels.
      <a class="text-link" href={importPath}>Import account</a>
    </p>
  {/if}
</section>

<style>
  .queue {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }

  .queue-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
    padding: 0 0.25rem;
  }

  .queue-count {
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    color: var(--foreground-mid);
  }

  .queue-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
</style>

<script lang="ts">
  import { importProblem } from "#lib/app/import-problem.js";
  import { updateGoalsFromRoster } from "#lib/app/goals-sync.js";
  import {
    getRosterArtifactsCached,
    getRosterWeaponsCached,
    loadRosterArtifacts,
    loadRosterWeapons,
    setRosterInventory,
    saveGuestInventory,
  } from "#lib/app/roster-inventory.js";
  import { rememberGuestImport, rosterSync } from "#lib/app/roster-sync.js";
  import { loadUpgradeCosts } from "#lib/app/upgrade-costs.js";
  import { authClient } from "#lib/auth-client.js";
  import { ownedFromGood } from "#lib/planner/owned-materials.js";
  import type { OwnedMaterials } from "#lib/planner/saved-materials.js";
  import { serializeGoodDocument } from "#lib/roster/good-export.js";
  import {
    applyGoodRoster,
    parseGoodText,
    readGoodFile,
  } from "#lib/roster/good-import.js";
  import {
    rosterLoadFailed,
    charactersHydrated,
    charactersOwned,
  } from "#lib/stores/roster.js";
  import RosterLoadError from "#lib/ui/components/RosterLoadError.svelte";
  import { rosterDocOf } from "#lib/sync/roster-doc.js";
  import Button from "#lib/ui/components/Button.svelte";
  import GoodImportModal from "#lib/ui/components/GoodImportModal.svelte";
  import IconCloudUp from "#lib/ui/icons/IconCloudUp.svelte";
  import OwnedMaterialsRow from "./OwnedMaterialsRow.svelte";
  import SettingsRow from "./SettingsRow.svelte";
  import SettingsSection from "./SettingsSection.svelte";

  const session = authClient.useSession();
  const rosterView = rosterSync().view;

  let fileInput = $state<HTMLInputElement | null>(null);
  let dragging = $state(false);
  let pasting = $state(false);
  let importing = $state(false);
  let importError = $state("");
  let importNote = $state("");

  const busy = $derived(importing || !$charactersHydrated);

  function openPaste() {
    importError = "";
    importProblem.set("");
    pasting = true;
  }

  function closePaste() {
    pasting = false;
    importError = "";
  }

  async function importFile(file: File | undefined) {
    if (!file || busy) return;
    importNote = "";
    importProblem.set("");
    const read = await readGoodFile(file);
    if (read.ok) await importGoodSource(read.text);
    else importError = read.message;
  }

  function chooseFile(event: Event & { currentTarget: HTMLInputElement }) {
    const file = event.currentTarget.files?.[0];
    // Cleared so choosing the same file again still counts as a change.
    event.currentTarget.value = "";
    void importFile(file);
  }

  function dropFile(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    void importFile(event.dataTransfer?.files[0]);
  }

  function dragOver(event: DragEvent) {
    event.preventDefault();
    dragging = !busy;
  }

  /** The file's amounts, or why it has some that can't be used. */
  async function readMaterials(
    raw: unknown,
  ): Promise<{ materials?: OwnedMaterials; problem?: string }> {
    if (!raw || typeof raw !== "object" || Object.keys(raw).length === 0)
      return {};
    try {
      const materials = ownedFromGood(raw, await loadUpgradeCosts());
      return materials
        ? { materials }
        : { problem: "No materials in this file could be read." };
    } catch (err) {
      console.error("Material list for GOOD import:", err);
      return { problem: "Materials weren't imported. Import again." };
    }
  }

  async function importGoodSource(text: string) {
    if (importing) return;
    if (!$charactersHydrated) {
      importError = "Roster is still loading — try again in a moment.";
      return;
    }

    importing = true;
    importError = "";
    importNote = "";
    importProblem.set("");

    try {
      const parsed = parseGoodText(text);
      if (!parsed.ok) {
        importError = parsed.message;
        return;
      }

      const { account } = $rosterView;
      const { materials, problem } = await readMaterials(parsed.materials);
      if (account !== $rosterView.account) {
        importError = "Account changed during import — import again.";
        return;
      }
      const next = applyGoodRoster($charactersOwned, parsed.characters);
      const ownedCount = next.filter((c) => c.isOwned).length;
      const inventory = {
        weapons: parsed.weapons,
        artifacts: parsed.artifacts,
      };
      const countLabel = `${ownedCount} owned character${ownedCount === 1 ? "" : "s"}`;

      // The inventory rides along with this one roster write when signed in.
      const draft = rosterDocOf(next, $rosterView.data);
      const sync = rosterSync();
      const write =
        $rosterView.account === null
          ? saveGuestInventory(
              materials
                ? {
                    ...inventory,
                    materials: {
                      materials,
                      updatedAt: new Date().toISOString(),
                    },
                  }
                : inventory,
              () => sync.commit(draft),
            )
          : {
              result: sync.commit(draft, {
                attach: { ...inventory, ...(materials ? { materials } : {}) },
              }),
              gearStored: true,
            };
      const result = await write.result;
      pasting = false;
      // The inventory cache has no account key: never fill it for another.
      if (result.account !== $rosterView.account) {
        importError = "Account changed during import — import again.";
        return;
      }
      // What the server left out is in `importProblem`.
      const gearOmitted =
        result.status === "sent" && !!result.omitted?.includes("weapons");
      // Even a refused save leaves the new roster in this tab, so its gear
      // goes with it.
      const { gearStored } = write;
      if (result.account !== null && !gearOmitted)
        setRosterInventory(inventory);
      if (problem) importError = problem;
      if (!gearStored)
        importError = materials
          ? "Weapons, artifacts and materials couldn't be saved in this browser."
          : "Weapons and artifacts couldn't be saved in this browser.";
      if (result.status === "local" && !result.stored) {
        importError = gearStored
          ? ($rosterView.error ?? "Couldn't save to this browser.")
          : "Your roster, weapons and artifacts couldn't be saved in this browser.";
        importNote = "";
        return;
      }
      if (result.status === "unsent" && !result.stored) {
        importError = "Couldn't save the import — try again.";
        importNote = "";
        return;
      }
      // Goals move only for weapons this browser kept.
      const weapons = gearStored ? inventory.weapons : [];
      if (result.status === "ask" && result.account === null)
        rememberGuestImport({ roster: draft, weapons });
      if (result.status === "local") await updateGoalsFromRoster(next, weapons);
      importNote =
        result.status === "unsent"
          ? result.error
            ? `Imported ${countLabel} on this device — not synced: ${result.error}`
            : `Imported ${countLabel} on this device — not synced`
          : result.status === "ask"
            ? ""
            : `Imported ${countLabel}.`;
    } catch (err) {
      console.error("GOOD import error:", err);
      importError = "Could not import that GOOD JSON.";
    } finally {
      importing = false;
    }
  }

  async function downloadGood() {
    importError = "";
    try {
      const [weapons, artifacts] = $session.data
        ? await Promise.all([
            loadRosterWeapons().catch(() => getRosterWeaponsCached() ?? []),
            loadRosterArtifacts().catch(() => getRosterArtifactsCached() ?? []),
          ])
        : [getRosterWeaponsCached() ?? [], getRosterArtifactsCached() ?? []];
      const doc = serializeGoodDocument({
        roster: $charactersOwned,
        weapons,
        artifacts,
      });
      const blob = new Blob([JSON.stringify(doc, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "lightkeepers-GOOD.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("GOOD export error:", err);
      importError = "Could not export GOOD.";
    }
  }
</script>

<SettingsSection id="import" title="Import & export">
  {#if $rosterLoadFailed}
    <RosterLoadError />
  {/if}
  <div
    class="drop"
    class:dragging
    role="group"
    aria-label="Import a GOOD file"
    ondragover={dragOver}
    ondragleave={() => (dragging = false)}
    ondrop={dropFile}
  >
    <span class="drop-icon" aria-hidden="true"><IconCloudUp size={26} /></span>
    <div class="drop-text">
      <span class="drop-title">Drop a GOOD .json here</span>
      <span class="drop-hint">
        Any GOOD scanner works.
        <a
          class="text-link"
          href="https://frzyc.github.io/genshin-optimizer/#/scanner"
          target="_blank"
          rel="noopener noreferrer">Find a scanner</a
        >
      </span>
    </div>
    <div class="drop-actions">
      <Button disabled={busy} onclick={openPaste}>Paste</Button>
      <Button
        variant="primary"
        disabled={busy}
        onclick={() => fileInput?.click()}
        >{importing ? "Importing…" : "Choose file"}</Button
      >
    </div>
    <input
      bind:this={fileInput}
      type="file"
      accept=".json,application/json"
      aria-label="GOOD file"
      hidden
      onchange={chooseFile}
    />
  </div>

  <p class="import-result" role="status" hidden={!importNote}>{importNote}</p>
  {#if importError && !pasting}
    <p class="import-result" role="alert">{importError}</p>
  {/if}
  {#if $importProblem && !pasting}
    <p class="import-result" role="alert">{$importProblem}. Import again.</p>
  {/if}

  <SettingsRow label="Export GOOD" hint="Roster, weapons and artifacts">
    <Button disabled={!$charactersHydrated} onclick={() => void downloadGood()}
      >Download</Button
    >
  </SettingsRow>
  <OwnedMaterialsRow />
</SettingsSection>

<GoodImportModal
  open={pasting}
  {importing}
  error={importError}
  disabled={!$charactersHydrated}
  onClose={closePaste}
  onImport={(text) => void importGoodSource(text)}
/>

<style>
  .drop {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: 1.1rem;
    border: var(--border-width) dashed rgba(255, 255, 255, 0.28);
    border-radius: var(--radius-md);
    transition: var(--control-transition);
  }

  .drop.dragging {
    border-color: var(--display-color);
    background: var(--control-fill);
  }

  .drop-icon {
    color: var(--foreground-mid);
  }

  .drop-text {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }

  .drop-title {
    font-family: var(--font-display);
    font-size: 0.9rem;
    font-weight: 500;
  }

  .drop-hint {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .drop-actions {
    display: flex;
    gap: 0.5rem;
  }

  .import-result {
    font-size: var(--text-sm);
  }

  @media (max-width: 639px) {
    .drop {
      flex-direction: column;
      align-items: stretch;
    }

    .drop-icon {
      display: none;
    }

    .drop-actions {
      flex-direction: row-reverse;
    }

    .drop-actions :global(.btn) {
      flex: 1 1 auto;
      min-height: 2.5rem;
    }
  }
</style>

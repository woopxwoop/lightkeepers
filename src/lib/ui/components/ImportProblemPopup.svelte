<script lang="ts">
  /**
   * An import that finished away from Settings couldn't save everything.
   * Settings shows the same message in its import section.
   */
  import { importProblem } from "#lib/app/import-problem.js";
  import { settingsPath } from "#lib/ui/nav-links.js";
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";
</script>

<ModalSheet
  open
  onclose={() => importProblem.set("")}
  labelledby="import-problem-title"
>
  {#snippet head()}
    <h2 id="import-problem-title" class="section-title">{$importProblem}</h2>
  {/snippet}
  <div class="flex justify-end">
    <a class="control control-primary" href={`${settingsPath}#import`}>
      Import again
    </a>
  </div>
</ModalSheet>

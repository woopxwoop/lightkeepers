<script lang="ts">
  /** An ignored character in the panel or sheet: who, and the way back. */
  import { characterHref } from "#lib/characters/character-href.js";
  import type { CharacterOwned } from "#lib/definitions.js";
  import { AUDIT_FILTER_LABEL } from "#lib/roster/audit-view.js";
  import Button from "#lib/ui/components/Button.svelte";
  import AuditHero from "./AuditHero.svelte";

  let {
    nameId,
    character,
    titled,
    onstop,
  }: {
    nameId: string;
    character: CharacterOwned;
    /** Off in the sheet, whose bar has the name. */
    titled: boolean;
    onstop: () => void;
  } = $props();
</script>

<article aria-label={titled ? undefined : (character.name ?? nameId)}>
  <AuditHero
    {character}
    href={characterHref(nameId)}
    kicker={AUDIT_FILTER_LABEL.ignored}
    ignored
    {titled}
  >
    {#snippet action()}
      <Button
        variant="secondary"
        aria-label="Stop ignoring {character.name ?? nameId}"
        data-ignore-toggle
        onclick={onstop}>Stop ignoring</Button
      >
    {/snippet}
  </AuditHero>
</article>

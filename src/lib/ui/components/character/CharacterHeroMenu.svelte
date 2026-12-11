<script lang="ts">
  /** Overflow menu on the character page hero: planner, emote, guides. */
  import { resolve } from "$app/paths";
  import { travelerElementKitId } from "#lib/characters/traveler-kits.js";
  import type { CharacterKit } from "#lib/types/character-kit.js";
  import ActionMenu, {
    type ActionMenuItem,
  } from "#lib/ui/components/ActionMenu.svelte";
  import type { CrimsonWitchLink } from "#lib/utils.js";

  let {
    kit,
    crimsonWitchLinks,
    onChooseEmote,
  }: {
    kit: CharacterKit;
    crimsonWitchLinks: readonly CrimsonWitchLink[];
    /** Omit to hide the emote entry. */
    onChooseEmote?: () => void;
  } = $props();

  let plannerAddHref = $derived(
    `${resolve("tools/planner")}?add=${encodeURIComponent(
      kit.is_traveler
        ? travelerElementKitId(kit.name_id, kit.element ?? "Pyro")
        : kit.name_id,
    )}`,
  );

  let items = $derived.by((): ActionMenuItem[] => {
    const list: ActionMenuItem[] = [
      { id: "planner", label: "Add to planner", href: plannerAddHref },
    ];
    if (onChooseEmote) {
      list.push({ id: "emote", label: "Choose emote", onclick: onChooseEmote });
    }
    for (const [index, link] of crimsonWitchLinks.entries()) {
      list.push({
        id: `crimson-witch-${link.element ?? index}`,
        label:
          crimsonWitchLinks.length === 1
            ? "Crimson Witch guide"
            : `Crimson Witch · ${link.label}`,
        href: link.url,
        external: true,
      });
    }
    return list;
  });
</script>

<ActionMenu label="Character actions" {items} />

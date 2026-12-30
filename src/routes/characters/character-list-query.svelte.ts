/**
 * The Characters list's filters, kept in the address bar so a filtered list
 * can be shared or reloaded. Construct during component init: the two
 * effects below need a component to belong to.
 *
 * Other query keys (the open drawer's `?c=`) pass through untouched:
 * `nextSearchPath` only rewrites the keys it is given.
 */
import { untrack } from "svelte";
import { browser } from "$app/env";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import {
  CHARACTER_ELEMENTS,
  CHARACTER_WEAPON_TYPES,
  toolbarHasElements,
  type CharacterSortKey,
  type OwnershipFilter,
} from "#lib/characters/character-filter.js";
import {
  addressUrl,
  nextSearchPath,
  readEnum,
  readList,
  sameSet,
  type QueryUrl,
} from "#lib/query-state.js";
import { useArrivals } from "#lib/ui/url-pick.js";

const RARITIES = ["4", "5"];
const OWNERSHIP_KEYS = ["all", "owned", "unowned"] as const;
const SORT_KEYS = ["release_date", "name", "game_id"] as const;

type Parsed = {
  rarity: string[];
  elements: string[];
  weapons: string[];
  owned: OwnershipFilter;
  q: string;
  sort: CharacterSortKey;
  asc: boolean;
};

function parse(url: QueryUrl): Parsed {
  return {
    rarity: readList(url, "rarity", RARITIES),
    elements: readList(url, "element", CHARACTER_ELEMENTS),
    weapons: readList(url, "weapon", CHARACTER_WEAPON_TYPES),
    owned: readEnum(url, "owned", OWNERSHIP_KEYS, "all"),
    q: url.searchParams.get("q") ?? "",
    sort: readEnum(url, "sort", SORT_KEYS, "release_date"),
    asc: url.searchParams.get("dir") === "asc",
  };
}

/**
 * Whether the Filters panel holds a filter that narrows the list. Parsed
 * values, not raw params: `?element=Bogus` or `?owned=all` carry no filter.
 */
function panelFilterActive(p: Parsed): boolean {
  return (
    p.rarity.length > 0 ||
    (p.elements.length > 0 &&
      !(browser && matchMedia(toolbarHasElements).matches)) ||
    p.weapons.length > 0 ||
    p.owned !== "all"
  );
}

export class CharacterListQuery {
  search = $state("");
  rarityFilter = $state(new Set<string>());
  elementFilter = $state(new Set<string>());
  weaponFilter = $state(new Set<string>());
  ownershipFilter = $state<OwnershipFilter>("all");
  sortBy = $state<CharacterSortKey>("release_date");
  sortAsc = $state(false);
  filtersOpen = $state(false);

  constructor() {
    const initial = parse(page.url);
    this.search = initial.q;
    this.rarityFilter = new Set(initial.rarity);
    this.elementFilter = new Set(initial.elements);
    this.weaponFilter = new Set(initial.weapons);
    this.ownershipFilter = initial.owned;
    this.sortBy = initial.sort;
    this.sortAsc = initial.asc;
    this.filtersOpen = panelFilterActive(initial);

    const arrived = useArrivals();

    /**
     * A link to this same route (e.g. the nav bar while filters are applied)
     * reuses the component, so the URL can change under seeded state. Rebuild
     * from the URL, untracked so typing can't re-trigger this, and declared
     * before the write effect so stale values are never mirrored back. Only
     * real differences are assigned: the write path trims `q` and drops
     * defaults, and reassigning those would fight the search input.
     */
    $effect(() => {
      const url = page.url;
      if (!arrived()) return;
      untrack(() => {
        const p = parse(url);
        if (!sameSet(this.rarityFilter, p.rarity))
          this.rarityFilter = new Set(p.rarity);
        if (!sameSet(this.elementFilter, p.elements))
          this.elementFilter = new Set(p.elements);
        if (!sameSet(this.weaponFilter, p.weapons))
          this.weaponFilter = new Set(p.weapons);
        if (p.owned !== this.ownershipFilter) this.ownershipFilter = p.owned;
        const open = panelFilterActive(p);
        if (open !== this.filtersOpen) this.filtersOpen = open;
        if (p.q !== this.search.trim()) this.search = p.q;
        if (p.sort !== this.sortBy) this.sortBy = p.sort;
        if (p.asc !== this.sortAsc) this.sortAsc = p.asc;
      });
    });

    $effect(() => {
      if (!browser) return;
      const next = nextSearchPath(addressUrl(page), {
        q: this.search.trim(),
        rarity: [...this.rarityFilter].sort(),
        element: [...this.elementFilter].sort(),
        weapon: [...this.weaponFilter].sort(),
        owned: this.ownershipFilter === "all" ? null : this.ownershipFilter,
        sort: this.sortBy === "release_date" ? null : this.sortBy,
        dir: this.sortAsc ? "asc" : null,
      });
      if (next) goto(next, { shallow: true, replace: true, state: page.state });
    });
  }
}

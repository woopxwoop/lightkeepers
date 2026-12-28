/**
 * The Planner page's materials, one kind at a time: tabs of cards.
 * Groups come from `groupMaterials`, totals from the goals' cost bag and what
 * is left from `materialsLeft`; this only decides where each one shows.
 */
import { costsForGoal } from "#lib/planner/calculator-goals.js";
import {
  groupMaterials,
  type MaterialGroup,
} from "#lib/planner/material-groups.js";
import type {
  MaterialLeft,
  MaterialsLeft,
} from "#lib/planner/owned-materials.js";
import {
  characterExpBooks,
  weaponExpOres,
} from "#lib/planner/planner-cost-view.js";
import {
  farmMaterialContributors,
  opensOn,
} from "#lib/planner/planner-itinerary.js";
import type {
  AggregatedUpgradeCosts,
  CalculatorGoal,
} from "#lib/types/calculator-goals.js";
import type {
  UpgradeCostsCatalog,
  UpgradeMaterialWeekday,
} from "#lib/types/upgrade-costs.js";

const MORA_ID = 202;
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const TABS = [
  { id: "domain", label: "Domains" },
  { id: "weekly", label: "Weekly bosses" },
  { id: "boss", label: "World bosses" },
  { id: "enemy", label: "Enemies" },
  { id: "other", label: "Specialties and gems" },
] as const satisfies readonly { id: MaterialGroup["kind"]; label: string }[];

export type MaterialTabId = MaterialGroup["kind"] | "exp";

export type MaterialAmount = {
  id: string;
  name: string;
  icon: string;
  /** Total every goal in scope needs. */
  needed: number;
  /** All of `needed` while what the player owns isn't known. */
  left: number;
  /** Null: this one is unknown. Undefined: the player saved no amounts. */
  owned?: number | null;
};

export type MaterialCard = {
  key: string;
  title: string;
  /** Talent book series ("Freedom"), which tells one domain's days apart. */
  series: string;
  /** Boss or enemy portrait. */
  art: string | null;
  days?: UpgradeMaterialWeekday[];
  /** When a domain is open, in words. Empty for everything else. */
  openDays: string;
  /** Only what is left to get. */
  materials: MaterialAmount[];
};

export type MaterialTab = {
  id: MaterialTabId;
  label: string;
  /** Materials left in the tab; Mora and EXP have none to count. */
  count: number | null;
  cards: MaterialCard[];
  /** What the player already has enough of. */
  done: MaterialAmount[];
};

export type MaterialDay = {
  day: UpgradeMaterialWeekday;
  today: boolean;
  cards: MaterialCard[];
};

function bookSeries(name: string): string {
  return (
    /^(?:Teachings of|Guide to|Philosophies of) (.+)$/.exec(name)?.[1] ?? ""
  );
}

/** "Open Mon, Thu and Sun", from Monday on. No days means it never closes. */
export function openDaysText(days: UpgradeMaterialWeekday[] = []): string {
  const open = [...WEEK.slice(1), WEEK[0]].filter((day) => days.includes(day));
  if (open.length === 0 || open.length === WEEK.length) return "Open every day";
  const last = open.pop();
  return `Open ${open.length ? `${open.join(", ")} and ` : ""}${last}`;
}

/**
 * An EXP pool counted in its best item, since any mix of books or ores counts.
 * `owned` is what brings `left` to 0, so the two always add up to `needed`.
 */
function expAmount(
  { needed, owned, left }: MaterialLeft,
  items: readonly { id: number; exp: number }[],
): ({ id: number } & MaterialLeft)[] {
  const best = items.reduce<{ id: number; exp: number } | null>(
    (top, item) => (item.exp > (top?.exp ?? 0) ? item : top),
    null,
  );
  if (!best || needed <= 0) return [];
  const total = Math.ceil(needed / best.exp);
  const short = Math.ceil(left / best.exp);
  return [
    {
      id: best.id,
      needed: total,
      left: short,
      owned: owned === null ? null : total - short,
    },
  ];
}

/**
 * Tabs the goals need something from, in the order they show. With `left`,
 * what the player has enough of moves from the cards to `done`.
 */
export function materialTabs(
  costs: AggregatedUpgradeCosts,
  catalog: UpgradeCostsCatalog,
  left: MaterialsLeft | null = null,
): MaterialTab[] {
  const amount = (
    id: string | number,
    needed: number,
    known?: MaterialLeft,
  ): MaterialAmount => {
    const meta = catalog.materials[String(id)];
    return {
      id: String(id),
      name: meta?.name ?? `Material ${id}`,
      icon: meta?.icon ?? `UI_ItemIcon_${id}`,
      needed,
      left: known ? known.left : needed,
      ...(known ? { owned: known.owned } : {}),
    };
  };
  const portraits = new Map<string, string>();
  for (const { sources } of Object.values(catalog.materials)) {
    const source = sources?.[0];
    if (source?.icon && !portraits.has(source.name))
      portraits.set(source.name, source.icon);
  }

  const groups = groupMaterials(costs.materials, catalog);
  const tabs: MaterialTab[] = TABS.map(({ id, label }) => {
    const cards = groups
      .filter((group) => group.kind === id)
      .map((group) => {
        const materials = group.materials.map((material) =>
          amount(
            material,
            costs.materials[material]!,
            left?.materials[material],
          ),
        );
        return {
          key: `${id}:${group.materials[0]}`,
          title: group.name,
          series: id === "domain" ? bookSeries(materials[0]!.name) : "",
          art:
            id === "domain" || id === "other"
              ? null
              : (portraits.get(group.name) ?? null),
          ...(group.days ? { days: group.days } : {}),
          openDays: id === "domain" ? openDaysText(group.days) : "",
          materials,
        };
      });
    const tab = splitDone(cards);
    const count = tab.cards.reduce((sum, c) => sum + c.materials.length, 0);
    return { id, label, count, ...tab };
  });

  const pools = [
    {
      key: "mora",
      title: "Mora",
      materials:
        costs.mora > 0 ? [amount(MORA_ID, costs.mora, left?.mora)] : [],
    },
    {
      key: "characterExp",
      title: "Character EXP",
      materials: left
        ? expAmount(left.characterExp, catalog.curves.avatarExpItems).map(
            (item) => amount(item.id, item.needed, item),
          )
        : characterExpBooks(costs.characterExp, catalog).map((item) =>
            amount(item.id, item.count),
          ),
    },
    {
      key: "weaponExp",
      title: "Weapon EXP",
      materials: left
        ? expAmount(left.weaponExp, catalog.curves.weaponExpItems).map((item) =>
            amount(item.id, item.needed, item),
          )
        : weaponExpOres(costs.weaponExp, catalog).map((item) =>
            amount(item.id, item.count),
          ),
    },
  ];
  tabs.push({
    id: "exp",
    label: "Mora and EXP",
    count: null,
    ...splitDone(
      pools.map((pool) => ({ ...pool, series: "", art: null, openDays: "" })),
      // "Character EXP", not the item it happens to be counted in.
      (card, material) => ({ ...material, name: card.title }),
    ),
  });
  return tabs.filter((tab) => tab.cards.length > 0 || tab.done.length > 0);
}

/** Moves finished materials out of their cards, and drops empty cards. */
function splitDone(
  cards: MaterialCard[],
  named = (_card: MaterialCard, material: MaterialAmount) => material,
): Pick<MaterialTab, "cards" | "done"> {
  return {
    cards: cards
      .map((card) => ({
        ...card,
        materials: card.materials.filter(({ left }) => left > 0),
      }))
      .filter((card) => card.materials.length > 0),
    done: cards.flatMap((card) =>
      card.materials
        .filter(({ left }) => left === 0)
        .map((material) => named(card, material)),
    ),
  };
}

/** Everything the goals need, when the player has all of it. Else null. */
export function allDone(tabs: MaterialTab[]): MaterialAmount[] | null {
  if (tabs.length === 0 || tabs.some((tab) => tab.cards.length > 0))
    return null;
  // Mora and EXP first.
  const pools = tabs.filter(({ id }) => id === "exp");
  return [...pools, ...tabs.filter(({ id }) => id !== "exp")].flatMap(
    ({ done }) => done,
  );
}

/** Domain cards under the next day each one opens, starting from today. */
export function materialDays(
  cards: MaterialCard[],
  today: UpgradeMaterialWeekday,
): MaterialDay[] {
  const start = WEEK.indexOf(today);
  let waiting = cards;
  const days: MaterialDay[] = [];
  for (let i = 0; i < WEEK.length; i++) {
    const day = WEEK[(start + i) % WEEK.length]!;
    const open = waiting.filter((card) => opensOn(card.days, day));
    if (open.length === 0) continue;
    waiting = waiting.filter((card) => !open.includes(card));
    days.push({ day, today: i === 0, cards: open });
  }
  return days;
}

export type MaterialNeed = {
  key: string;
  name: string;
  /** What the player has of it, if they saved amounts. */
  material: MaterialAmount | null;
  goals: CalculatorGoal[];
};

/** Who needs what is on a card. An EXP card is one need, whatever the item. */
export function cardNeeds(
  card: MaterialCard,
  goals: CalculatorGoal[],
  costs: AggregatedUpgradeCosts,
  catalog: UpgradeCostsCatalog,
): MaterialNeed[] {
  const pool = card.key;
  if (pool === "mora" || pool === "characterExp" || pool === "weaponExp") {
    const material = card.materials[0] ?? null;
    const known = material?.owned !== undefined;
    return [
      {
        key: pool,
        name: known ? material!.name : card.title,
        material: known ? material : null,
        goals: goals.filter((goal) => costsForGoal(goal, catalog)[pool] > 0),
      },
    ];
  }
  const contributors = farmMaterialContributors(
    goals,
    catalog,
    costs.materials,
  );
  return card.materials.map((material) => {
    const { id, name } = material;
    const ids = new Set(contributors.get(id)?.map((ref) => ref.id));
    return {
      key: id,
      name,
      material: material.owned === undefined ? null : material,
      goals: goals.filter((goal) => ids.has(goal.id)),
    };
  });
}

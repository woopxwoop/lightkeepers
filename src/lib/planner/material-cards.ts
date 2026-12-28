/**
 * The Planner page's materials, one kind at a time: tabs of cards.
 * Groups come from `groupMaterials` and amounts from the goals' cost bag;
 * this only decides where each one shows.
 */
import { costsForGoal } from "#lib/planner/calculator-goals.js";
import {
  groupMaterials,
  type MaterialGroup,
} from "#lib/planner/material-groups.js";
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
  materials: MaterialAmount[];
};

export type MaterialTab = {
  id: MaterialTabId;
  label: string;
  /** Materials in the tab; Mora and EXP have none to count. */
  count: number | null;
  cards: MaterialCard[];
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

/** Tabs that have something to get, in the order they show. */
export function materialTabs(
  costs: AggregatedUpgradeCosts,
  catalog: UpgradeCostsCatalog,
): MaterialTab[] {
  const amount = (id: string | number, needed: number): MaterialAmount => {
    const meta = catalog.materials[String(id)];
    return {
      id: String(id),
      name: meta?.name ?? `Material ${id}`,
      icon: meta?.icon ?? `UI_ItemIcon_${id}`,
      needed,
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
          amount(material, costs.materials[material]!),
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
    const count = cards.reduce((sum, card) => sum + card.materials.length, 0);
    return { id, label, count, cards };
  });

  const pools = [
    {
      key: "mora",
      title: "Mora",
      materials: costs.mora > 0 ? [amount(MORA_ID, costs.mora)] : [],
    },
    {
      key: "characterExp",
      title: "Character EXP",
      materials: characterExpBooks(costs.characterExp, catalog).map((item) =>
        amount(item.id, item.count),
      ),
    },
    {
      key: "weaponExp",
      title: "Weapon EXP",
      materials: weaponExpOres(costs.weaponExp, catalog).map((item) =>
        amount(item.id, item.count),
      ),
    },
  ];
  tabs.push({
    id: "exp",
    label: "Mora and EXP",
    count: null,
    cards: pools
      .filter((pool) => pool.materials.length > 0)
      .map((pool) => ({ ...pool, series: "", art: null, openDays: "" })),
  });
  return tabs.filter((tab) => tab.cards.length > 0);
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
    return [
      {
        key: pool,
        name: card.title,
        goals: goals.filter((goal) => costsForGoal(goal, catalog)[pool] > 0),
      },
    ];
  }
  const contributors = farmMaterialContributors(
    goals,
    catalog,
    costs.materials,
  );
  return card.materials.map(({ id, name }) => {
    const ids = new Set(contributors.get(id)?.map((ref) => ref.id));
    return { key: id, name, goals: goals.filter((goal) => ids.has(goal.id)) };
  });
}

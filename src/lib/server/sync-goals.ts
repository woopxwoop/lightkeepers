import { EMOTE_PACK } from "#lib/characters/emote-pack.js";
import { goalItem } from "#lib/planner/goal-edit.js";
import { goalRowIcon, goalRowSummary } from "#lib/planner/goal-row.js";
import { groupMaterials } from "#lib/planner/material-groups.js";
import type { SyncGoalScope } from "#lib/server/validation/goals.js";
import { assetUrl } from "#lib/asset-urls.js";
import { craftChainsFromCatalog } from "#lib/planner/upgrade-costs.js";
import {
  aggregateGoalCosts,
  costsForGoal,
  parseGoalsState,
} from "#lib/planner/calculator-goals.js";
import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";

/**
 * List every saved goal, but total only the requested scope. `needs` adds what
 * each goal needs by itself, so the app can total any of them without the site.
 */
export async function syncGoals(
  data: unknown,
  load: () => Promise<UpgradeCostsCatalog>,
  selection: SyncGoalScope = { scope: "starred" },
  { needs = false } = {},
) {
  const { goals } = parseGoalsState({ goals: data });
  if (!goals.length)
    return {
      goals: [],
      mora: 0,
      materials: [],
      groups: [],
      crafting: [],
      exp: [],
      ...(needs ? { needs: {} } : {}),
    };

  // Companion clients use the upload error contract even for CDN failures.
  const catalog = await load().catch((cause: unknown) => {
    throw new Error("Could not load planner costs", { cause });
  });
  const included = goals.filter((goal) => {
    if (selection.scope === "goal") return goal.id === selection.goal;
    return selection.scope === "all" || goal.starred;
  });
  const costs = aggregateGoalCosts(included, catalog);
  const { avatarExpItems, weaponExpItems } = catalog.curves;
  function item(id: string) {
    // As the planner does, keep going when a material has no entry.
    const meta = catalog.materials[id];
    const name = meta?.name ?? `Material ${id}`;
    const url = meta && assetUrl(meta.icon);
    return url ? { name, icon: url } : { name };
  }
  const pools = [
    { kind: "character", amount: costs.characterExp, items: avatarExpItems },
    { kind: "weapon", amount: costs.weaponExp, items: weaponExpItems },
  ] as const;
  return {
    goals: goals.map((goal) => {
      const name =
        goal.kind === "character"
          ? (catalog.characters.find((c) => c.name_id === goal.name_id)?.name ??
            goal.name_id)
          : (catalog.weapons.find((w) => w.id === goal.weapon_id)?.name ??
            "Weapon " + goal.weapon_id);
      const icon = goalRowIcon(goal, catalog, EMOTE_PACK);
      return {
        id: goal.id,
        name,
        kind: goal.kind,
        item: goalItem(goal),
        starred: !!goal.starred,
        summary: goalRowSummary(goal, catalog),
        start: goal.start,
        target: goal.target,
        ...(icon ? { icon } : {}),
      };
    }),
    mora: costs.mora,
    materials: Object.entries(costs.materials)
      .filter(([, amount]) => amount > 0)
      .map(([id, amount]) => ({ id, ...item(id), amount })),
    groups: groupMaterials(costs.materials, catalog).map(
      ({ icon, ...group }) => {
        const url = icon && assetUrl(icon);
        return url ? { ...group, icon: url } : group;
      },
    ),
    // Up to the highest rank needed: a rank above it is no use to these goals.
    crafting: craftChainsFromCatalog(catalog)
      .map((chain) =>
        chain.slice(
          0,
          1 + chain.findLastIndex((id) => (costs.materials[id] ?? 0) > 0),
        ),
      )
      .filter((chain) => chain.length > 1)
      .map((chain) =>
        chain.map((id) => ({
          id: String(id),
          name: item(String(id)).name,
        })),
      ),
    exp: pools
      .filter((pool) => pool.amount > 0)
      .map(({ kind, amount, items }) => ({
        kind,
        amount,
        items: items.map(({ id, exp }) => ({
          ...item(String(id)),
          value: exp,
        })),
      })),
    ...(needs
      ? {
          needs: Object.fromEntries(
            goals.map((goal) => {
              const { mora, materials, characterExp, weaponExp } = costsForGoal(
                goal,
                catalog,
              );
              const exp = { character: characterExp, weapon: weaponExp };
              return [goal.id, { mora, materials, exp }];
            }),
          ),
        }
      : {}),
  };
}

/**
 * Whose materials the Planner shows: every goal, the starred ones, or one.
 * It lasts for the visit and is never saved, so the page opens on every goal.
 */
import type { CalculatorGoal } from "#lib/types/calculator-goals.js";

export type MaterialScope = "all" | "starred" | { goalId: string };

/** The one goal being shown, or null. `goals` leaves out staged removals. */
export function shownGoal(
  scope: MaterialScope,
  goals: CalculatorGoal[],
): CalculatorGoal | null {
  if (typeof scope === "string") return null;
  return goals.find((goal) => goal.id === scope.goalId) ?? null;
}

/** Back to every goal once the one being shown is gone. */
export function currentScope(
  scope: MaterialScope,
  goals: CalculatorGoal[],
): MaterialScope {
  return typeof scope === "string" || shownGoal(scope, goals) ? scope : "all";
}

/** Picking the goal already shown goes back to every goal. */
export function toggleGoalScope(
  scope: MaterialScope,
  goalId: string,
): MaterialScope {
  return typeof scope !== "string" && scope.goalId === goalId
    ? "all"
    : { goalId };
}

export function scopedGoals(
  scope: MaterialScope,
  goals: CalculatorGoal[],
): CalculatorGoal[] {
  if (scope === "starred") return goals.filter((goal) => goal.starred);
  const shown = shownGoal(scope, goals);
  return shown ? [shown] : goals;
}

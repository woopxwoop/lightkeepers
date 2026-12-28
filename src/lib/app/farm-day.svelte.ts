/**
 * The weekday domains are on, which changes at the server reset. Checked again
 * when the player comes back to the tab. Call during component initialization.
 */
import { todayWeekday } from "#lib/planner/planner-itinerary.js";

export function useFarmDay() {
  let today = $state(todayWeekday());
  $effect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") today = todayWeekday();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  });
  return {
    get today() {
      return today;
    },
  };
}

import type { Audit, Checked, Talent, Level } from "../src/audit.ts";
import type { LiveGoal } from "../src/live.ts";
import { characters } from "./data.ts";

const next = ["Furina", "Neuvillette", "Mavuika", "Citlali", "Escoffier", "SkirkNew", "Xilonen", "Kazuha", "Yelan"];
const weaponIcon = (key: string) => "https://api.lightkeepers.moe/genshin/ui/UI_EquipIcon_" + key + "_Awaken.webp";
const level = (current: number, cap: number, target: number, icon: string | null = null): Level => ({
  current,
  cap,
  target,
  targetCap: 90,
  reached: current >= target && cap === 90,
  icon,
});
const talent = (kind: Talent["kind"], current: number, target: number): Talent => {
  const label = { normal: "Normal", skill: "Skill", burst: "Burst" }[kind];
  return {
    kind,
    label,
    name: label,
    current,
    target,
    reached: current >= target,
    currentPct: current * 10,
    targetPct: target * 10,
  };
};

export function sampleAudit(hasRoster: boolean, done: boolean, goals: LiveGoal[], hidden: Set<string>): Audit {
  const owned = characters(hasRoster).characters.filter((c) => c.owned);
  const result: Audit = {
    hasRoster,
    buildNext: [],
    onTrack: [],
    ignored: [],
    ungraded: null,
    skipped: 0,
    emptyMessage: "Everyone meets their Builds targets.",
  };
  for (const { id, name, icon, element, splash } of owned) {
    const portrait = { id, name, icon, element, splash };
    if (hidden.has(id)) {
      result.ignored.push(portrait);
      continue;
    }
    const rank = next.indexOf(id);
    const needs = !done && rank >= 0;
    const row: Checked = {
      ...portrait,
      usage: rank < 0 ? null : [22, 19, 17, 15, 14, 12, 11, 10, 8][rank] + "%",
      planner: !needs ? "none" : goals.some((g) => g.item === id) ? "in_planner" : "add",
      level: needs ? level(80, 80, 80) : level(90, 90, 90),
      weapon: level(90, 90, 90, weaponIcon("Sword_Regalis")),
      talents: [talent("burst", needs ? 8 : 9, 9), talent("skill", needs ? 6 : 8, 8), talent("normal", 1, 1)],
    };
    if (needs && id === "Neuvillette") {
      row.level = level(90, 90, 90);
      row.weapon = level(80, 80, 90, weaponIcon("Catalyst_Iudex"));
      row.talents = [talent("normal", 8, 10), talent("skill", 6, 9), talent("burst", 6, 6)];
    } else if (needs && (rank === 2 || rank === 5)) {
      row.talents[2] = talent("normal", 6, 9);
    } else if (needs && [3, 6, 7].includes(rank)) {
      row.level = level(90, 90, 90);
      if (rank === 6) row.talents[0] = talent("burst", 9, 9);
    } else if (needs && id === "Yelan") {
      row.weapon = level(80, 80, 80, weaponIcon("Bow_Worldbane"));
    }
    (needs ? result.buildNext : result.onTrack).push(row);
  }
  result.buildNext.sort((a, b) => next.indexOf(a.id) - next.indexOf(b.id));
  result.ignored.sort((a, b) => a.name.localeCompare(b.name));
  return result;
}

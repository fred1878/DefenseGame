import type {
  EnemySpellStatus,
  EnemySpellStatusMap,
} from "../../combat/rules/enemySpellStatus";
import {
  ENEMY_STATUS_HP,
  type EnemyHpStatus,
  type EnemyStatusHpConfig,
} from "../../config/enemyStatusHpColors";
import { BAR_RED, type DarkAgesBarColors } from "./darkAgesBar";

function conditionActive(
  status: EnemyHpStatus,
  s: Readonly<EnemySpellStatus> | undefined,
  terrainSlow: boolean,
): boolean {
  switch (status) {
    case "slowed":
      return (
        terrainSlow ||
        (s !== undefined && s.slowRemainingMs > 0 && s.slowPct > 0)
      );
    case "stunned":
      return s !== undefined && s.stunRemainingMs > 0;
    case "rooted":
      return s !== undefined && s.rootRemainingMs > 0;
    case "cursed":
      return s !== undefined && s.curseRemainingMs > 0 && s.cursePct > 0;
    case "bleed":
      return s !== undefined && s.bleedRemainingMs > 0 && s.bleedDps > 0;
    case "brittle":
      return s !== undefined && s.brittleRemainingMs > 0 && s.brittlePct > 0;
    default:
      return false;
  }
}

/** Index of the highest-priority live damage-over-time status. */
function bestDotIndex(
  s: Readonly<EnemySpellStatus>,
  config: EnemyStatusHpConfig,
): number {
  const priority = config.priority;
  let limit = priority.length;
  for (const dot of s.dots.values()) {
    if (dot.remainingMs <= 0 || dot.dps <= 0) continue;
    const kind = config.dotStatus[dot.damageType];
    for (let i = 0; i < limit; i++) {
      if (priority[i]!.status === kind) {
        limit = i;
        break;
      }
    }
  }
  return limit;
}

/** Colours of the highest-priority active status, or the default enemy red. */
export function enemyStatusHpBarColors(
  statuses: EnemySpellStatusMap,
  enemy: { readonly id: string; readonly terrainSlowPct: number },
  config: EnemyStatusHpConfig = ENEMY_STATUS_HP,
): DarkAgesBarColors {
  const s = statuses.get(enemy.id);
  const terrainSlow = enemy.terrainSlowPct > 0;
  if (!s && !terrainSlow) return BAR_RED;
  const priority = config.priority;

  const limit =
    s && s.dots.size > 0 ? bestDotIndex(s, config) : priority.length;

  // A control effect or curse above that dot still wins.
  for (let i = 0; i < limit; i++) {
    const entry = priority[i]!;
    if (conditionActive(entry.status, s, terrainSlow)) return entry.color;
  }
  return priority[limit]?.color ?? BAR_RED;
}

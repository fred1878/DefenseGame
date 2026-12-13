import { spellTargetMode } from "../../content/spellTargeting";
import { requireSpellNumber, type SpellDefinition } from "../../content/spells";
import type { AutoCastCombatEnemy } from "./spellAutoCastCombatEnemy";
import type { GroundAimEnemy } from "./spellGroundAim";
import { spellBlastRadiusWu } from "./spellRadius";

/**
 * Spell-authored reach from the player center (WU). Each enemy also gets its
 * pick radius (`groundAimEnemyRadiusFrac` × sprite width), matching blast hit
 * checks that use `blastRadius + enemy.radius`. Ground casts place the center
 * up to max ground range toward the target; novas detonate on the caster.
 */
export function spellAutoCastAoEEnemyReachMaxWu(
  def: SpellDefinition,
): number | null {
  if (spellTargetMode(def) === "ground") {
    return (
      requireSpellNumber(def, "groundTargetMaxRangeWu") +
      spellBlastRadiusWu(def)
    );
  }
  if (def.mechanicType === "blast" && def.centerOnCaster) {
    return spellBlastRadiusWu(def);
  }
  return null;
}

function enemyWithinAoEReach(
  playerX: number,
  playerY: number,
  enemy: GroundAimEnemy,
  baseReach: number,
): boolean {
  const d = Math.hypot(enemy.x - playerX, enemy.y - playerY);
  return d <= baseReach + enemy.radius;
}

/** Any living enemy whose body is within spell reach plus blast placement rules. */
export function hasLivingEnemyWithinRange(
  playerX: number,
  playerY: number,
  enemies: readonly GroundAimEnemy[],
  baseReach: number,
): boolean {
  return enemies.some(
    (e) => e.alive && enemyWithinAoEReach(playerX, playerY, e, baseReach),
  );
}

/** Focused enemy in reach, else nearest living enemy in reach (novas). */
export function pickNearestEnemyForAoEReach(
  playerX: number,
  playerY: number,
  focusEnemyId: string | null,
  enemies: readonly GroundAimEnemy[],
  baseReach: number,
): AutoCastCombatEnemy | null {
  const living = enemies.filter((e) => e.alive);
  if (focusEnemyId) {
    const focus = living.find((e) => e.id === focusEnemyId);
    if (focus && enemyWithinAoEReach(playerX, playerY, focus, baseReach)) {
      return { id: focus.id, x: focus.x, y: focus.y };
    }
  }
  let best: AutoCastCombatEnemy | null = null;
  let bestD = Infinity;
  for (const e of living) {
    if (!enemyWithinAoEReach(playerX, playerY, e, baseReach)) continue;
    const d = Math.hypot(e.x - playerX, e.y - playerY);
    if (d < bestD) {
      bestD = d;
      best = { id: e.id, x: e.x, y: e.y };
    }
  }
  return best;
}

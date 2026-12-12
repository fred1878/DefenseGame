import { spellTargetMode } from "../../content/spellTargeting";
import { requireSpellNumber, type SpellDefinition } from "../../content/spells";
import type { GroundAimEnemy } from "./spellGroundAim";
import { nearestEnemy } from "./spellMechanics";
import { spellBlastRadiusWu } from "./spellRadius";

/**
 * Max center-to-enemy distance (WU) before auto-cast may fire, so the AoE edge
 * can still reach them. Ground casts place the center up to max ground range
 * toward the target; novas detonate on the caster.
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

export function hasLivingEnemyWithinRange(
  playerX: number,
  playerY: number,
  enemies: readonly GroundAimEnemy[],
  maxRange: number,
): boolean {
  const living = enemies.filter((e) => e.alive);
  return nearestEnemy(playerX, playerY, living, maxRange) !== null;
}

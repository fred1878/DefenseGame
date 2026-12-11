import type { Damageable } from "./DamageSystem";
import { playerStatusHealingMult } from "./playerStatusRuntime";
import { talentHealingReceivedMult } from "./talentHooks";

/**
 * Heals `damageable` by `amount`, capped at its max HP.
 *
 * Iron Stomach lifts every heal the player receives, whatever its source, so
 * this stays the one place a heal is applied. It lives outside `SpellEffects`
 * because the economy sim prices talent heals through `talentCombat` in Node,
 * where a module that imports Phaser cannot load.
 */
export function applyHealAmount(damageable: Damageable, amount: number): void {
  if (amount <= 0) return;
  const heal =
    damageable.team === "player"
      ? amount * talentHealingReceivedMult() * playerStatusHealingMult()
      : amount;
  const before = damageable.hp;
  damageable.hp = Math.min(damageable.maxHp, damageable.hp + heal);
  damageable.alive = damageable.hp > 0;
  const applied = damageable.hp - before;
  if (applied > 0) damageable.onHealed?.(applied);
}

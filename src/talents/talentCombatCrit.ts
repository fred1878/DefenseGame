import type {
  DamageCause,
  DamageDelivery,
  DamageHit,
} from "../combat/rules/DamageSystem";
import {
  noteCombustionCrit,
  noteCombustionNonCrit,
  resetCritChance,
} from "./talentCombatCritChance";
import { noteCritWindow, resetCritClock } from "./talentCombatCritClock";
import {
  noteWagerFlip,
  noteWildcard,
  resetCritCoin,
} from "./talentCombatCritCoin";
import { noteCritCounted, resetCritDamage } from "./talentCombatCritDamage";
import { talentSceneHooks } from "./talentCombatScene";
import { combatAbilities } from "./talentCombatState";

/**
 * The crit family, in rule modules:
 *
 * - `talentCombatCritChance` — the rows that add to a crit roll, Combustion's
 *   stacks and The Twenty-First's sure-crit counter.
 * - `talentCombatCritDamage` — the rows that lift a crit, the kill-banked
 *   stacks and Lucky 7's crit counter.
 * - `talentCombatCritRolls` — the rolls and riders the resolver reads: the
 *   reroll, the double crit, Sharp Edge, Fate's Favour, Snake Eyes, a control.
 * - `talentCombatCritClock` — Fate's Clock's two move-speed windows.
 * - `talentCombatCritCoin` — the wager coin's live pricing and its flips.
 *
 * This file stays the path every caller imports: it re-exports the crit rows a
 * caller reads and owns the two scene hooks that fan a landed hit out to them.
 */

export { critChanceBonus } from "./talentCombatCritChance";
export { critHastePct, critMoveSpeedPct } from "./talentCombatCritClock";
export { wagerCoinPct } from "./talentCombatCritCoin";
export {
  critDamageBonus,
  meleeKillStacks,
  newestMeleeKillAt,
} from "./talentCombatCritDamage";
export {
  controlCritMult,
  critRerollPct,
  doubleCritBonusPct,
  incomingHitDamage,
  negatePlayerHit,
  weaponFlatDamage,
} from "./talentCombatCritRolls";

/** Scene hook: a player-dealt hit crit, with the numbers its roll used. */
export function noteCrit(
  targetId: string,
  cause?: DamageCause,
  critChancePct = 0,
  critDamagePct = 0,
  dealt = 0,
  delivery?: DamageDelivery,
): void {
  const abilities = combatAbilities();
  const hooks = talentSceneHooks();
  if (cause === "spell") {
    noteCombustionCrit();
    if (abilities.powderKeg) hooks?.spawnKeg(targetId);
  }
  const burn = abilities.spellCritBurn;
  // Ignite rides spell crits only, never weapon, proc, talent or reflect crits.
  // It burns until the target dies; a stronger crit raises the burn rate.
  if (burn && cause === "spell" && dealt > 0) {
    hooks?.applyBurn(
      targetId,
      (dealt * burn.pctPerSec) / 100,
      Number.POSITIVE_INFINITY,
    );
  }
  // Gambler's Edge: a melee weapon crit leaves a bleed worth a share of it.
  const bleed = abilities.meleeCritBleed;
  if (bleed && cause === "weapon" && delivery === "melee" && dealt > 0) {
    hooks?.applyBleed(targetId, (dealt * bleed.pct) / 100, bleed.ms);
  }
  // Fate's Clock rank 1: a melee crit and a direct spell crit each open a
  // window. A damage-over-time tick refreshes neither.
  noteCritWindow(cause, delivery);
  noteCritCounted();
  noteWagerFlip(critChancePct, critDamagePct);
}

/** Scene hook: a player-dealt hit that could crit and did not. */
export function noteNonCrit(targetId: string, hit: DamageHit): void {
  if (hit.cause === "spell") noteCombustionNonCrit();
  noteWildcard(targetId, hit);
}

/** Drop the night's crit stacks, counters and coin windows. */
export function resetCrit(): void {
  resetCritChance();
  resetCritDamage();
  resetCritClock();
  resetCritCoin();
}

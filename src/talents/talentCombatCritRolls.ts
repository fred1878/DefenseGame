import { playerTuning } from "../config/player";
import { gameplayRandom } from "../core/rng";
import { talentCritChance } from "./talentCombatCritChance";
import { frostCritDamageBonus } from "./talentCombatCritDamage";
import { combatAbilities } from "./talentCombatState";

/**
 * The crit rolls and riders the resolver asks for: Loaded Dice' reroll,
 * Oddsmaker's double crit, Sharp Edge's flat weapon damage, Fate's Favour and
 * Snake Eyes on a hit taken, and a control's own crit roll.
 */

/**
 * Fate's Clock rank 3: a control rolls the player's spell crit chance on its
 * own, apart from whatever the applying ability rolled, and a crit control
 * lasts longer by the player's bonus crit damage.
 */
export function controlCritMult(targetId: string): number {
  if (!combatAbilities().controlCrit) return 1;
  const chancePct =
    playerTuning().critChancePct + talentCritChance(targetId, true);
  if (chancePct <= 0) return 1;
  if (gameplayRandom() * 100 >= chancePct) return 1;
  // The crit damage stat, not a one-shot rider such as Lucky 7's next crit:
  // a control that stretched by it would bank that bonus again every roll.
  const critDamagePct = playerTuning().critDamagePct + frostCritDamageBonus();
  return 1 + Math.max(0, critDamagePct) / 100;
}

/** Sharp Edge: flat weapon damage from the player's crit chance. */
export function weaponFlatDamage(critChancePct: number): number {
  const sharp = combatAbilities().critWeaponDamage;
  if (!sharp || sharp.perCritPct <= 0) return 0;
  return (
    Math.floor(Math.max(0, critChancePct) / sharp.perCritPct) * sharp.damage
  );
}

/** Fate's Favour: a crit on the defence halves the hit taken. */
export function incomingHitDamage(
  amount: number,
  critChancePct: number,
): number {
  const fate = combatAbilities().fateRoll;
  if (!fate || gameplayRandom() * 100 >= critChancePct) return amount;
  return amount / 2;
}

/** Snake Eyes: an enemy crit rolls your crit chance; a crit takes no damage. */
export function negatePlayerHit(
  critChancePct: number,
  incomingCrit: boolean,
): boolean {
  if (!combatAbilities().snakeEyes || !incomingCrit) return false;
  return gameplayRandom() * 100 < critChancePct;
}

/** Oddsmaker: the extra damage of a double crit (0 = no double-crit node). */
export function doubleCritBonusPct(): number {
  return combatAbilities().doubleCrit?.bonusPct ?? 0;
}

/** Loaded Dice: the share of failed crit rolls that are taken again. */
export function critRerollPct(): number {
  return combatAbilities().critReroll?.chancePct ?? 0;
}

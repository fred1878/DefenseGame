import type { DamageHit } from "../combat/rules/DamageSystem";
import { isHardControlled, isMeleeWeaponHit } from "./talentCombatScene";
import { combatAbilities } from "./talentCombatState";

/**
 * Crit chance: the rows that add to one of the player's rolls — Combustion's
 * banked stacks, the bonus against a controlled target, the spell-only rows
 * and Gambler's Edge's melee row — and The Twenty-First's sure-crit counter.
 */

/** Combustion stacks: spell hits that could crit and did not, since the last spell crit. */
let nonCritStacks = 0;
/** Player hits whose crit was rolled (The Twenty-First counts them). */
let critHits = 0;

/** Combustion stacks, which the crit damage row also reads. */
export function combustionStacks(): number {
  return nonCritStacks;
}

/** Combat crit chance from talent state alone (Combustion stacks). */
export function stackedCritChancePct(): number {
  const comb = combatAbilities().combustion;
  return comb ? nonCritStacks * comb.critChancePct : 0;
}

/**
 * Crit chance talents add to one of the player's rolls, apart from the base
 * stat. `spell` marks a spell roll, which also earns the spell-only rows.
 */
export function talentCritChance(targetId: string, spell: boolean): number {
  const abilities = combatAbilities();
  let bonus = spell ? stackedCritChancePct() : 0;
  if (abilities.critVsControlPct > 0 && isHardControlled(targetId)) {
    bonus += abilities.critVsControlPct;
  }
  if (spell) bonus += abilities.spellCritChancePct;
  return bonus;
}

/**
 * Crit chance one player-dealt hit earns, left of the base stat and of the
 * sure-crit counter: a coin priced on a miss spends no sure-crit hit.
 */
export function hitCritChanceBonus(targetId: string, hit: DamageHit): number {
  let bonus = talentCritChance(targetId, hit.cause === "spell");
  // Gambler's Edge: the crit chance is bought for melee weapon hits only.
  if (isMeleeWeaponHit(hit)) bonus += combatAbilities().meleeCritChancePct;
  return bonus;
}

/** Crit chance bonus for one player-dealt hit, counted from the hook. */
export function critChanceBonus(targetId: string, hit?: DamageHit): number {
  const abilities = combatAbilities();
  let bonus =
    hit === undefined
      ? talentCritChance(targetId, false)
      : hitCritChanceBonus(targetId, hit);
  // The Twenty-First: one hit in every `hits` is certain to crit. A control's
  // own roll does not spend one of those hits.
  const sure = abilities.sureCrit;
  if (sure && sure.hits > 0) {
    critHits += 1;
    if (critHits % sure.hits === 0) bonus += 100;
  }
  return bonus;
}

/** Combustion: a crit spends the whole banked stack. */
export function noteCombustionCrit(): void {
  if (combatAbilities().combustion) nonCritStacks = 0;
}

/** Combustion: a hit that could crit and did not banks a stack. */
export function noteCombustionNonCrit(): void {
  if (combatAbilities().combustion) nonCritStacks += 1;
}

/** Drop the Combustion stacks and the sure-crit count. */
export function resetCritChance(): void {
  nonCritStacks = 0;
  critHits = 0;
}

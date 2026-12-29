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
/** Loaded Deck: kills banked this night, each loading one card. */
let loadedKills = 0;

/** Combustion stacks, which the crit damage row also reads. */
export function combustionStacks(): number {
  return nonCritStacks;
}

/** Loaded Deck: live cards, capped at the deck size. */
export function loadedDeckStacks(): number {
  const deck = combatAbilities().loadedDeck;
  return deck ? Math.min(deck.maxStacks, loadedKills) : 0;
}

/** Loaded Deck: crit chance the loaded cards add, plus the full-deck bonus. */
export function loadedDeckCritChancePct(): number {
  const deck = combatAbilities().loadedDeck;
  if (!deck) return 0;
  const stacks = loadedDeckStacks();
  const full = stacks >= deck.maxStacks ? deck.fullDeckCritChancePct : 0;
  return stacks * deck.chancePct + full;
}

/** Loaded Deck: crit damage the loaded cards add. */
export function loadedDeckCritDamagePct(): number {
  const deck = combatAbilities().loadedDeck;
  return deck ? loadedDeckStacks() * deck.damagePct : 0;
}

/** Loaded Deck: a kill loads another card for the night, up to a full deck. */
export function noteLoadedDeckKill(): void {
  const deck = combatAbilities().loadedDeck;
  if (deck) loadedKills = Math.min(deck.maxStacks, loadedKills + 1);
}

/** Loaded Deck: a landed hit on the player discards one card, down to zero. */
export function noteLoadedDeckHitTaken(): void {
  const deck = combatAbilities().loadedDeck;
  if (deck)
    loadedKills = Math.max(0, Math.min(deck.maxStacks, loadedKills) - 1);
}

/** The Twenty-First: hits counted toward the next certain crit. */
export function sureCritCounter(): { current: number; max: number } | null {
  const sure = combatAbilities().sureCrit;
  if (!sure || sure.hits <= 0) return null;
  return { current: critHits % sure.hits, max: sure.hits };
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
  // Loaded Deck's cards lift every crit roll, weapon or spell.
  bonus += loadedDeckCritChancePct();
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

/** Drop the Combustion stacks, the sure-crit count and the loaded cards. */
export function resetCritChance(): void {
  nonCritStacks = 0;
  critHits = 0;
  loadedKills = 0;
}

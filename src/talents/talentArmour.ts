/**
 * Armour from the talent tree: Adaptive Armor's stacks, Bulwark Stance's
 * slashing gate, Bone Guard's per-enemy armour and Sentinel's share of max HP.
 * The scene pushes the live total into the gear resolver every frame.
 */

import { gearMeleeDamageType } from "../gear/gearRuntime";
import { combatAbilities, combatClockMs } from "./talentCombatState";

/** Adaptive Armor: stacks banked and when the refreshed buff lapses. */
let armourStacks = 0;
let armourStacksUntil = 0;

/** Adaptive Armor: a hit adds a stack (to the cap) and refreshes the window. */
export function noteArmourStack(): void {
  const armour = combatAbilities().armourStacks;
  if (!armour) return;
  armourStacks = Math.min(armour.maxStacks, armourStacks + 1);
  armourStacksUntil = combatClockMs() + armour.ms;
}

/** Armour Adaptive Armor currently adds, or 0 once the window has lapsed. */
export function adaptiveArmourBonus(): number {
  const armour = combatAbilities().armourStacks;
  if (!armour) return 0;
  if (combatClockMs() >= armourStacksUntil) {
    armourStacks = 0;
    return 0;
  }
  return armourStacks * armour.armourPerRank;
}

/** How much of Adaptive Armor's window is left, in ms (0 or less = lapsed). */
export function armourWindowRemainingMs(): number {
  return armourStacksUntil - combatClockMs();
}

/** Bulwark Stance: flat armour while the equipped melee weapon slashes. */
function slashingArmourBonus(): number {
  const slashing = combatAbilities().slashingArmour;
  if (!slashing || gearMeleeDamageType() !== "slashing") return 0;
  return slashing.armour;
}

/** The scene facts the armour talents read: the player and the nearby enemies. */
export type ArmourHost = {
  /** The player's max HP (Sentinel prices its armour on it; 0 = no player). */
  maxHp: number;
  /** How many enemies stand within `rangeWu` of the player (Bone Guard). */
  enemiesInRange: (rangeWu: number) => number;
};

/** Bone Guard: armour for every enemy standing within range of the player. */
function armourPerEnemyBonus(host: ArmourHost): number {
  const per = combatAbilities().armourPerEnemyInRange;
  if (!per) return 0;
  return host.enemiesInRange(per.rangeWu) * per.armour;
}

/** Sentinel: armour worth a share of the player's max HP. */
function armourFromMaxHpBonus(host: ArmourHost): number {
  const pct = combatAbilities().armourFromMaxHpPct;
  return host.maxHp > 0 && pct > 0 ? (host.maxHp * pct) / 100 : 0;
}

/** Armour talents add live this frame (the scene pushes it into the resolver). */
export function liveArmour(host: ArmourHost): number {
  return (
    adaptiveArmourBonus() +
    slashingArmourBonus() +
    armourPerEnemyBonus(host) +
    armourFromMaxHpBonus(host)
  );
}

/** New night: no Adaptive Armor stacks. */
export function resetArmourState(): void {
  armourStacks = 0;
  armourStacksUntil = 0;
}

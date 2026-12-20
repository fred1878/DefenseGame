import type { DamageCause } from "../combat/rules/DamageSystem";
import { gearElementDamagePct } from "../gear/gearRuntime";
import {
  combustionStacks,
  loadedDeckCritDamagePct,
} from "./talentCombatCritChance";
import { talentPlayer } from "./talentCombatScene";
import { combatAbilities, combatClockMs } from "./talentCombatState";

/**
 * Crit damage: the rows that lift a crit — Combustion's stacks, Gambler's
 * Edge's melee-kill stacks, All In at low health, Fate's Clock's frost share,
 * Reckless Spellweaving's kills — and Lucky 7's crit counter.
 */

/** Player crits this night (Lucky 7 counts them). */
let critCount = 0;
/** Reckless Spellweaving: kills this night, each adding spell crit damage. */
let nightKills = 0;
/** Gambler's Edge: melee kills whose crit damage stack is still running. */
const meleeKillAt: number[] = [];

/** Fate's Clock rank 2: crit damage worth a share of the frost bonus. */
export function frostCritDamageBonus(): number {
  const sharePct = combatAbilities().frostCritDamagePct;
  if (sharePct <= 0) return 0;
  return (gearElementDamagePct("frost") * sharePct) / 100;
}

/** Live melee-kill crit stacks, dropping every stack past its window. */
export function meleeKillStacks(): number {
  const stack = combatAbilities().critDamageOnMeleeKill;
  if (!stack) {
    meleeKillAt.length = 0;
    return 0;
  }
  while (
    meleeKillAt.length > 0 &&
    combatClockMs() - meleeKillAt[0]! >= stack.ms
  ) {
    meleeKillAt.shift();
  }
  return meleeKillAt.length;
}

/** When the newest melee kill landed (undefined before the first one). */
export function newestMeleeKillAt(): number | undefined {
  return meleeKillAt[meleeKillAt.length - 1];
}

/** Combat crit damage from talent state alone (All In, melee-kill stacks, loaded cards). */
export function stackedCritDamagePct(): number {
  const abilities = combatAbilities();
  let bonus = loadedDeckCritDamagePct();
  const killStack = abilities.critDamageOnMeleeKill;
  if (killStack) bonus += meleeKillStacks() * killStack.pctPerStack;
  // All In: nothing at half health, the full cap on the last hit point.
  const allIn = abilities.critDamageAtLowHp;
  const player = talentPlayer();
  if (allIn && player && player.maxHp > 0) {
    const missing = Math.min(1, Math.max(0, 1 - player.hp / player.maxHp));
    bonus += allIn.maxPct * Math.min(1, Math.max(0, (missing - 0.5) / 0.5));
  }
  return bonus;
}

/** Crit damage bonus for player-dealt hits (spell rows read `cause`). */
export function critDamageBonus(cause?: DamageCause): number {
  const abilities = combatAbilities();
  let bonus = stackedCritDamagePct();
  // Fate's Clock rank 2: a share of the frost damage bonus is crit damage.
  bonus += frostCritDamageBonus();
  // Reckless Spellweaving and Combustion stacks apply to spell crits only.
  if (cause === "spell") {
    const comb = abilities.combustion;
    if (comb) bonus += combustionStacks() * comb.critDamagePct;
    bonus +=
      abilities.spellCritDamagePct +
      nightKills * abilities.spellCritDamagePerKillPct;
  }
  // Lucky 7: the bonus is read before the crit is counted, so test the next.
  const seven = abilities.luckySeven;
  if (seven && (critCount + 1) % seven.every === 0) bonus += seven.pct;
  return bonus;
}

/** Reckless Spellweaving: kills banked this night toward spell crit damage. */
export function spellCritKills(): number {
  return nightKills;
}

/** Reckless Spellweaving: bank one kill toward the night's spell crit damage. */
export function noteSpellCritKill(): void {
  if (combatAbilities().spellCritDamagePerKillPct > 0) nightKills += 1;
}

/** Gambler's Edge: bank one melee kill, capped at the node's stack count. */
export function noteMeleeCritKill(now: number): void {
  const stack = combatAbilities().critDamageOnMeleeKill;
  if (!stack) return;
  meleeKillAt.push(now);
  while (meleeKillAt.length > stack.maxStacks) meleeKillAt.shift();
}

/** A player-dealt crit landed: the counters read it on the next crit. */
export function noteCritCounted(): void {
  critCount += 1;
}

/** Drop the night's crit counter, kill counter and kill-banked stacks. */
export function resetCritDamage(): void {
  critCount = 0;
  nightKills = 0;
  meleeKillAt.length = 0;
}

import type { DamageCause, DamageDelivery } from "../combat/rules/DamageSystem";
import { combatAbilities, combatClockMs } from "./talentCombatState";

/**
 * Fate's Clock's windows: a melee crit and a direct spell crit each open their
 * own move-speed window, and a damage-over-time tick opens neither.
 */

/** Fate's Clock: the melee-crit and spell-crit move-speed windows, kept apart. */
let meleeCritSpeedUntil = 0;
let spellCritSpeedUntil = 0;
/** Card Sharp: when the crit-triggered haste window ends. */
let critHasteUntil = 0;

const NO_CRIT_SPEED = { meleePct: 0, spellPct: 0 };
const NO_CRIT_HASTE = { attackSpeedPct: 0, moveSpeedPct: 0 };

/** A burn or ground-zone tick, not the spell hit that applied it. */
function isDamageOverTime(delivery?: DamageDelivery): boolean {
  return delivery === "dot" || delivery === "lingerTick";
}

/**
 * Fate's Clock rank 1: move speed from the melee-crit and spell-crit windows.
 * They are independent, so a build that lands both is faster than either alone.
 * Read per frame by the defense scene; zeros once a window lapses.
 */
export function critMoveSpeedPct(): { meleePct: number; spellPct: number } {
  const speed = combatAbilities().critMoveSpeed;
  if (!speed) return NO_CRIT_SPEED;
  return {
    meleePct: combatClockMs() < meleeCritSpeedUntil ? speed.meleePct : 0,
    spellPct: combatClockMs() < spellCritSpeedUntil ? speed.spellPct : 0,
  };
}

/** Card Sharp: attack and move speed from a crit, read per frame. */
export function critHastePct(): {
  attackSpeedPct: number;
  moveSpeedPct: number;
} {
  const haste = combatAbilities().critHaste;
  if (!haste || combatClockMs() >= critHasteUntil) return NO_CRIT_HASTE;
  return {
    attackSpeedPct: haste.attackSpeedPct,
    moveSpeedPct: haste.moveSpeedPct,
  };
}

/** Card Sharp: when the crit-haste window ends (ms on the scene clock). */
export function critHasteUntilMs(): number {
  return critHasteUntil;
}

/** Fate's Clock: when the melee-crit move-speed window ends. */
export function meleeCritMoveSpeedUntilMs(): number {
  return meleeCritSpeedUntil;
}

/** Fate's Clock: when the spell-crit move-speed window ends. */
export function spellCritMoveSpeedUntilMs(): number {
  return spellCritSpeedUntil;
}

/** Fate's Clock rank 1: a crit opens the window its own kind owns. */
export function noteCritWindow(
  cause?: DamageCause,
  delivery?: DamageDelivery,
): void {
  const abilities = combatAbilities();
  const haste = abilities.critHaste;
  if (haste) critHasteUntil = combatClockMs() + haste.ms;
  const speed = abilities.critMoveSpeed;
  if (!speed) return;
  if (cause === "weapon" && delivery === "melee") {
    meleeCritSpeedUntil = combatClockMs() + speed.ms;
  } else if (cause === "spell" && !isDamageOverTime(delivery)) {
    spellCritSpeedUntil = combatClockMs() + speed.ms;
  }
}

/** Drop the crit windows. */
export function resetCritClock(): void {
  meleeCritSpeedUntil = 0;
  spellCritSpeedUntil = 0;
  critHasteUntil = 0;
}

import { emptyAbilities } from "./talentAbilities";
import type { TalentAbilities } from "./talentAbilities";

/**
 * State the talent combat runtime shares across its modules: the learned
 * abilities and the clock the scene last reported. One owner, so a split module
 * reads them without importing the runtime that writes them.
 */
let abilities: TalentAbilities = emptyAbilities();
let nowMs = 0;

/** The learned talent abilities this run reads (empty before the first night). */
export function combatAbilities(): TalentAbilities {
  return abilities;
}

/** Install the learned abilities (the combat runtime resets its own state). */
export function setCombatAbilities(next: TalentAbilities): void {
  abilities = next;
}

/** The clock the scene last reported, in ms. */
export function combatClockMs(): number {
  return nowMs;
}

/** Report the scene clock (movement and the night tick both land here). */
export function noteCombatClock(now: number): void {
  nowMs = now;
}

/**
 * Lightning Shield: a timed player buff that adds armour and answers the next
 * few melee hits by shocking and stunning the attacker. The rules are pure so
 * the scene only reads the run's timer and charge count.
 */

/** Armour the buff adds while it holds; 0 once it has expired. */
export function lightningShieldArmourBonus(
  endsAt: number,
  armour: number,
  nowMs: number,
): number {
  return endsAt > nowMs ? Math.max(0, armour) : 0;
}

/** The shield answers this hit while it holds and a charge is left. */
export function lightningShieldAnswers(
  endsAt: number,
  charges: number,
  nowMs: number,
): boolean {
  return endsAt > nowMs && charges > 0;
}

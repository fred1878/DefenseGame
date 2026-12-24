/**
 * Canonical order of one combat frame's steps. Adventure runs all six phases
 * through this list; Defense runs its player move, attack and spell phases
 * through it after its status setup, so like-named steps keep one order.
 */
export const COMBAT_TICK_PHASES = [
  "status",
  "move",
  "attack",
  "spell",
  "enemy",
  "projectile",
] as const;

export type CombatTickPhase = (typeof COMBAT_TICK_PHASES)[number];

export type CombatTickSteps = Partial<Record<CombatTickPhase, () => void>>;

/** Run the steps that are present, in the shared combat order. */
export function runCombatTickOrder(steps: CombatTickSteps): void {
  for (const phase of COMBAT_TICK_PHASES) {
    steps[phase]?.();
  }
}

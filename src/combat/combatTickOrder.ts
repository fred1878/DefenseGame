/**
 * Canonical order of one combat frame's steps. Adventure runs all six phases
 * through this list; Defense runs its player status, move, attack and spell
 * phases through it, so like-named steps keep one order.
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

/** Steps may return any value; only `false` stops the rest of the frame. */
export type CombatTickStep = () => unknown;

export type CombatTickSteps = Partial<Record<CombatTickPhase, CombatTickStep>>;

/**
 * Run the steps that are present, in the shared combat order. A step that
 * returns `false` stops the rest of the frame: Defense uses this for its
 * settled-night status phase, which cancels the channel and returns early.
 * Returns false when a step stopped the frame, true when it ran in full.
 */
export function runCombatTickOrder(steps: CombatTickSteps): boolean {
  for (const phase of COMBAT_TICK_PHASES) {
    if (steps[phase]?.() === false) return false;
  }
  return true;
}

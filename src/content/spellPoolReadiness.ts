import type { SpellDefinition, SpellId } from "./spells";

/**
 * Highest `implementationPhase` wired for defense combat (pool + bar).
 * Ice Wall and Shadowform are the phase-5 rows; both resolve in defense.
 */
export const SHIPPED_DEFENSE_SPELL_PHASE = 5;

const POOL_READY_ALPHA = 1;
const POOL_ON_BAR_ALPHA = 0.5;
const POOL_COMING_SOON_ALPHA = 0.48;

/**
 * Spells that can be dragged from the town pool onto the night bar.
 * A later `implementationPhase` may stay `castableInDefense` for data parity
 * and still be greyed out until that phase ships.
 */
export function isSpellPoolSelectable(def: SpellDefinition): boolean {
  return (
    def.castableInDefense &&
    def.implementationPhase <= SHIPPED_DEFENSE_SPELL_PHASE
  );
}

export function poolSpellIconAlpha(
  spellId: SpellId,
  barSlots: readonly SpellId[],
  poolSelectable: boolean,
): number {
  if (!poolSelectable) return POOL_COMING_SOON_ALPHA;
  if (barSlots.includes(spellId)) return POOL_ON_BAR_ALPHA;
  return POOL_READY_ALPHA;
}
